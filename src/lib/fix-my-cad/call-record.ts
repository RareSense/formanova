/**
 * Saves a fix conversation (voice or typed) the way sales calls are saved: the
 * run's stored input is the record. Its own workflow (`fix_cad_post_call`) and
 * its own local retry list, so no lead is read from it, sales Ruby never loads
 * it as a past call, and the sales retry never sends it.
 */
import { authenticatedFetch } from '@/lib/authenticated-fetch';
import type { RecordingSummary } from '@/lib/ruby-call/call-recorder';
import { retryUnsavedCalls, saveCallRecord, saveOnPageHide, type SaveDeps } from '@/lib/ruby-call/post-call-save';
import { isRubyDevMode } from '@/lib/ruby-call/sales-call-api';
import type { CallEndReason, CallTurn } from '@/lib/ruby-call/webrtc-call';
import { knownReference } from './draft-api';
import type { AddedPicture, FixChange } from './storage';

export const FIX_POST_CALL_WORKFLOW = 'fix_cad_post_call';
export const FIX_PURPOSE = 'cad_fix';
const STORE_KEY = 'ruby_unsaved_fix_calls';

/** One conversation as the hooks know it; the screen adds the CAD and its changes. */
export interface FixSession {
  sessionId: string;
  mode: 'voice' | 'text';
  turns: CallTurn[];
  startedAt: number;
  reason: CallEndReason | 'page_closed';
  /** Changes that existed when it began. */
  startIds: Set<string>;
  /** The call audio, recorded and uploaded like a sales call (voice only). */
  recording?: RecordingSummary | null;
}

export function buildFixCallRecord(
  args: FixSession & {
    assetId: string; changes: FixChange[]; endedAt: number;
    /** The improve run Submit started in this call, if any (owner 2026-12-11: link the call to it). */
    improveWorkflowId?: string | null;
    edits?: Record<string, unknown>;
    pictures?: AddedPicture[];
    removedPhotos?: number[];
  },
): Record<string, unknown> {
  const image = (src: string | null | undefined) => {
    const ref = knownReference(src);
    return ref ? { asset_id: ref.asset_id || null, sha256: ref.sha256 } : null;
  };
  return {
    purpose: FIX_PURPOSE,
    cad_asset_id: args.assetId,
    call_session_id: args.sessionId,
    mode: args.mode,
    reason: args.reason,
    started_at: new Date(args.startedAt).toISOString(),
    ended_at: new Date(args.endedAt).toISOString(),
    turns: args.turns.filter((t) => t.text.trim())
      .map((t) => ({ role: t.role, text: t.text.trim(), start_ms: t.start_ms, end_ms: t.end_ms })),
    // The audio's uploaded parts (hashes only), like a sales call record.
    recording: args.recording ?? null,
    improve_workflow_id: args.improveWorkflowId ?? null,
    // Pictures by reference only (already uploaded by the draft): a submit clears the draft, the call keeps them.
    changes: args.changes.map((c, i) => ({
      n: i + 1, text: c.text, source: c.source, marks: c.marks.length, added_in_this_call: !args.startIds.has(c.id),
      ...(c.field ? { field: c.field } : {}),
      ...(c.note ? { comment: c.note } : {}),
      image: image(c.picture),
    })),
    edits: args.edits ?? {},
    pictures: (args.pictures ?? []).map((pic) => ({ note: pic.note, image: image(pic.src) })),
    removed_photos: args.removedPhotos ?? [],
  };
}

/** Browsers refuse a keepalive request over 64 KB; under it the save survives a reload. */
const KEEPALIVE_LIMIT = 60_000;

async function save(payload: Record<string, unknown>, opts: { keepalive?: boolean } = {}): Promise<void> {
  // The local Ruby service keeps no records.
  if (isRubyDevMode()) return;
  const body = JSON.stringify({ payload, return_nodes: ['clean'] });
  const res = await authenticatedFetch(`/api/run/state/${FIX_POST_CALL_WORKFLOW}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    // Every save goes out with keepalive when it fits: a page reloaded right after the call still sends it (staging, 5-minute call lost).
    keepalive: opts.keepalive ?? body.length < KEEPALIVE_LIMIT,
  });
  if (!res.ok) throw new Error('fix_call_not_saved');
}

/** Whether the server already has this call (a reload before the answer came back), as the sales saver asks. */
async function alreadySaved(payload: Record<string, unknown>): Promise<boolean> {
  const id = payload.call_session_id;
  if (isRubyDevMode() || typeof id !== 'string' || !id) return false;
  const res = await authenticatedFetch(`/api/history/workflows/me?workflow_name=${FIX_POST_CALL_WORKFLOW}&limit=20&offset=0`);
  if (!res.ok) return false;
  const data = await res.json();
  const runs = (Array.isArray(data) ? data : (data?.workflows ?? [])) as { status?: string; input?: Record<string, unknown> }[];
  return runs.some((r) => (r.status === 'running' || r.status === 'completed') && r.input?.call_session_id === id);
}

const deps: SaveDeps = {
  save,
  alreadySaved,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  // The shared saver names one key; here it is swapped for our own.
  storage: () => {
    try {
      const store = localStorage;
      return {
        getItem: () => store.getItem(STORE_KEY),
        setItem: (_: string, value: string) => store.setItem(STORE_KEY, value),
        removeItem: () => store.removeItem(STORE_KEY),
      } as unknown as Storage;
    } catch {
      return null;
    }
  },
};

/** Conversations already sent from this page: one save per session id (a failed one is retried from the local copy). */
const sent = new Set<string>();
const first = (record: Record<string, unknown>) => {
  const id = String(record.call_session_id ?? '');
  if (!id) return true;
  if (sent.has(id)) return false;
  sent.add(id);
  return true;
};

/** Saves at once (with retries, kept on the device until the server has it). False when this session was already sent. */
export const saveFixCall = async (owner: string, record: Record<string, unknown>) => (
  first(record) ? saveCallRecord(owner, record, deps) : false
);
/** The page is closing: the same save, with keepalive, once per session id. */
export const saveFixCallOnPageHide = (owner: string, record: Record<string, unknown>) => {
  if (first(record)) saveOnPageHide(owner, record, deps);
};
/** Whether this session was already sent from this page. */
export const fixCallSent = (sessionId: string) => sent.has(sessionId);
export const retryFixCalls = (owner: string) => retryUnsavedCalls(owner, deps);
