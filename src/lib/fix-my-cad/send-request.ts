/**
 * The notes the user sends with an improve, built from the saved draft. Limits
 * mirror the backend (src/cad_versions/fix_request.py): the screen says why a
 * draft is too big instead of cutting the user's words.
 */
import type { FixRequestBody } from '@/lib/cad-versions-api';
import type { RequestFacts } from './facts';
import type { FixDraft } from './storage';

export const MAX_CHANGES = 20;
export const MAX_ADDED_PICTURES = 5;
const MAX_TEXT = 1000;
const MAX_WORDS = 1500;

/** A change as the team reads it: their words, then their comment on the marked picture. */
export function changeText(change: { text: string; note?: string }): string {
  const note = change.note?.trim();
  return note ? `${change.text}\nComment: ${note}` : change.text;
}

/** One line per original photo they marked removed (nothing is deleted). */
export function removedPhotoLines(removed: number[] | undefined): string[] {
  return [...new Set(removed ?? [])].sort((a, b) => a - b).map((i) => `Removed picture ${i + 1}: do not use their photo ${i + 1}.`);
}

/**
 * The request words the team gets: their words (edited or as first written),
 * then one line each for an edited piece type and dimensions. The send body has
 * no field for those (owner 2026-12-10: they travel in the request text).
 * Undefined when none of the three was edited.
 */
export function requestWords(edits: Partial<RequestFacts>, originalWords: string): string | undefined {
  const words = edits.words?.trim();
  const lines = [
    edits.pieceType?.trim() && `Piece: ${edits.pieceType.trim()}`,
    edits.dimensions?.trim() && `Dimensions: ${edits.dimensions.trim()}`,
  ].filter(Boolean);
  if (!words && !lines.length) return undefined;
  return [words || originalWords.trim(), lines.join('\n')].filter(Boolean).join('\n\n');
}

/** Why the draft cannot be sent as it is; null when it can. */
export function sendLimitReason(draft: FixDraft, originalWords = ''): string | null {
  if (!draft.changes.length) return 'Add at least one change first.';
  if (draft.changes.length + removedPhotoLines(draft.removedPhotos).length > MAX_CHANGES) return `You can send up to ${MAX_CHANGES} changes. Remove some first.`;
  if (draft.pictures.length > MAX_ADDED_PICTURES) return `You can send up to ${MAX_ADDED_PICTURES} added pictures. Remove some first.`;
  const long = draft.changes.findIndex((c) => changeText(c).length > MAX_TEXT);
  if (long >= 0) return `Change ${long + 1} is longer than ${MAX_TEXT} characters. Shorten it first.`;
  const comment = draft.pictures.findIndex((p) => p.note.length > MAX_TEXT);
  if (comment >= 0) return `The note on picture ${comment + 1} is longer than ${MAX_TEXT} characters. Shorten it first.`;
  const { metal, weightAsked } = draft.edits;
  const words = requestWords(draft.edits, originalWords);
  if ((words?.length ?? 0) > MAX_WORDS || [metal, weightAsked].some((v) => (v?.length ?? 0) > MAX_TEXT)) {
    return 'A field you edited in My request is too long. Shorten it first.';
  }
  return null;
}

export type UploadPicture = (dataUrl: string) => Promise<{ asset_id: string }>;

/** Saves every picture to the account and builds the body. Throws if any picture fails: nothing is sent half-built. */
export async function buildFixRequest(
  draft: FixDraft, upload: UploadPicture, callSessionId?: string, originalWords = '',
): Promise<FixRequestBody> {
  const changes: FixRequestBody['changes'] = [];
  for (const change of draft.changes) {
    changes.push({
      text: changeText(change),
      source: change.source,
      ...(change.picture ? { marked_asset_id: (await upload(change.picture)).asset_id } : {}),
    });
  }
  for (const text of removedPhotoLines(draft.removedPhotos)) changes.push({ text, source: 'words' });
  const images: NonNullable<FixRequestBody['images']> = [];
  for (const added of draft.pictures) images.push({ asset_id: (await upload(added.src)).asset_id, comment: added.note });

  const edit = (value: string | undefined) => value?.trim() || undefined;
  const edited = {
    words: requestWords(draft.edits, originalWords),
    metal: edit(draft.edits.metal),
    weight: edit(draft.edits.weightAsked),
  };
  const edited_request = Object.fromEntries(Object.entries(edited).filter(([, v]) => v));
  return {
    schema: 1,
    changes,
    ...(images.length ? { images } : {}),
    ...(Object.keys(edited_request).length ? { edited_request } : {}),
    ...(callSessionId ? { call_session_id: callSessionId } : {}),
  };
}
