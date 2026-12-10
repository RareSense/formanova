/**
 * The unsent fix in the user's account: a string in the CAD version asset's own
 * metadata (`fix_draft`), through the existing asset endpoint. Pictures are
 * uploaded once and stored by reference. Saving a draft never sends or charges.
 */
import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { uploadToAzure } from '@/lib/microservices-api';
import type { FixDraft } from './storage';

/** The page's own cap (plan 2.3); the server has none that we know of. */
export const DRAFT_MAX_BYTES = 100_000;

export interface DraftRemote {
  /** Null when the account has no draft; throws when it could not be read. */
  load(assetId: string): Promise<FixDraft | null>;
  /** Resolves only once the server has it. */
  save(assetId: string, draft: FixDraft): Promise<void>;
}

interface ImageRef { asset_id: string; sha256: string }

const SHA256 = /^[a-f0-9]{64}$/;
const address = (assetId: string) => `/api/assets/${encodeURIComponent(assetId)}`;
/** Pictures already in the account, so one is never uploaded twice. */
const known = new Map<string, ImageRef>();

export async function reference(dataUrl: string): Promise<ImageRef> {
  const have = known.get(dataUrl);
  if (have) return have;
  const type = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? 'image/jpeg';
  // No asset type: the backend accepts only jewelry/model/inspiration photos and answered 422 to
  // 'cad_fix_image' (2026-12-10, every marked picture failed on staging). The draft reads pictures
  // back by their hash, so the id is only needed for a submit, which the backend must allow first.
  const done = await uploadToAzure(dataUrl, type);
  const sha256 = /artifacts\/([a-f0-9]{64})/.exec(done.sas_url ?? '')?.[1];
  if (!sha256) throw new Error('picture_not_saved');
  const ref = { asset_id: done.asset_id ?? '', sha256 };
  known.set(dataUrl, ref);
  return ref;
}

/** The saved reference of a picture already uploaded (by the draft), or null. Never uploads. */
export function knownReference(dataUrl: string | null | undefined): ImageRef | null {
  return dataUrl ? known.get(dataUrl) ?? null : null;
}

/** Uploads any picture not yet saved, at most `ms` long; failures are skipped (the call is saved without that link). */
export async function warmReferences(dataUrls: string[], ms = 3000): Promise<void> {
  const all = Promise.allSettled(dataUrls.filter((u) => u && !known.has(u)).map((u) => reference(u)));
  await Promise.race([all, new Promise((resolve) => setTimeout(resolve, ms))]);
}

/** The picture as a data URL again; null when it no longer exists. */
async function picture(ref: ImageRef): Promise<string | null> {
  if (!SHA256.test(ref?.sha256 ?? '')) return null;
  const res = await authenticatedFetch(`/api/artifacts/${ref.sha256}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('picture_not_read');
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  known.set(dataUrl, ref);
  return dataUrl;
}

async function serialize(draft: FixDraft): Promise<string> {
  const changes = [];
  for (const { picture: src, ...change } of draft.changes) {
    changes.push({ ...change, image: src ? await reference(src) : null });
  }
  const pictures = [];
  for (const { src, ...added } of draft.pictures) pictures.push({ ...added, image: await reference(src) });
  const text = JSON.stringify(
    {
      v: 1, rev: draft.rev ?? 0, updated_at: draft.updatedAt ?? 0, changes, pictures, edits: draft.edits,
      ...(draft.removedPhotos?.length ? { removed_photos: draft.removedPhotos } : {}),
    },
    // Mark points: a ten-thousandth of the picture is finer than any finger.
    (key, value) => ((key === 'x' || key === 'y') && typeof value === 'number' ? Math.round(value * 1e4) / 1e4 : value),
  );
  if (new TextEncoder().encode(text).length > DRAFT_MAX_BYTES) throw new Error('draft_too_big');
  return text;
}

export const accountDraft: DraftRemote = {
  async load(assetId) {
    const res = await authenticatedFetch(address(assetId));
    if (!res.ok) throw new Error('draft_not_read');
    const raw = (await res.json())?.metadata?.fix_draft;
    if (typeof raw !== 'string') return null;
    let stored;
    try {
      stored = JSON.parse(raw);
    } catch {
      return null;
    }
    if (stored?.v !== 1 || !Array.isArray(stored.changes) || !Array.isArray(stored.pictures)) return null;
    const changes = [];
    for (const { image, ...change } of stored.changes) changes.push({ ...change, picture: image ? await picture(image) : null });
    const pictures = [];
    for (const { image, ...added } of stored.pictures) {
      const src = await picture(image);
      if (src) pictures.push({ ...added, src });
    }
    const removed = Array.isArray(stored.removed_photos)
      ? stored.removed_photos.filter((n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0)
      : [];
    return {
      v: 1, rev: stored.rev, updatedAt: stored.updated_at, changes, pictures, edits: stored.edits ?? {},
      ...(removed.length ? { removedPhotos: removed } : {}),
    };
  },

  async save(assetId, draft) {
    const text = await serialize(draft);
    const res = await authenticatedFetch(address(assetId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metadata: { fix_draft: text } }),
    });
    if (!res.ok) throw new Error('draft_not_saved');
  },
};

const byId = <T extends { id: string }>(first: T[], then: T[]) => [
  ...first.filter((a) => !then.some((b) => b.id === a.id)),
  ...then,
];

/** Both copies kept: used only when this device edited before it could read the account's. */
export function mergeDrafts(server: FixDraft, local: FixDraft): FixDraft {
  return {
    v: 1,
    rev: Math.max(server.rev ?? 0, local.rev ?? 0) + 1,
    updatedAt: Math.max(server.updatedAt ?? 0, local.updatedAt ?? 0),
    changes: byId(server.changes, local.changes),
    pictures: byId(server.pictures, local.pictures),
    edits: { ...server.edits, ...local.edits },
    removedPhotos: local.removedPhotos ?? server.removedPhotos,
  };
}
