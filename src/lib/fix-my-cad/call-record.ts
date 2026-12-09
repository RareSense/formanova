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
import type { FixChange } from './storage';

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
  args: FixSession & { assetId: string; changes: FixChange[]; endedAt: number },
): Record<string, unknown> {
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
    // Words and counts only: the pictures stay with the draft.
    changes: args.changes.map((c, i) => ({
      n: i + 1, text: c.text, source: c.source, marks: c.marks.length, added_in_this_call: !args.startIds.has(c.id),
    })),
  };
}

async function save(payload: Record<string, unknown>, opts: { keepalive?: boolean } = {}): Promise<void> {
  // The local Ruby service keeps no records.
  if (isRubyDevMode()) return;
  const res = await authenticatedFetch(`/api/run/state/${FIX_POST_CALL_WORKFLOW}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload, return_nodes: ['clean'] }),
    keepalive: opts.keepalive,
  });
  if (!res.ok) throw new Error('fix_call_not_saved');
}

const deps: SaveDeps = {
  save,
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

export const saveFixCall = (owner: string, record: Record<string, unknown>) => saveCallRecord(owner, record, deps);
export const saveFixCallOnPageHide = (owner: string, record: Record<string, unknown>) => saveOnPageHide(owner, record, deps);
export const retryFixCalls = (owner: string) => retryUnsavedCalls(owner, deps);
