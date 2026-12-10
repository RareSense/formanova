/**
 * Saves a survey call the way sales and Improve calls are saved: the survey_post_call run's stored input is the
 * record, kept on the device until the server has it (shared saver, its own local list), sent with keepalive.
 */
import type { RecordingSummary } from '@/lib/ruby-call/call-recorder';
import { retryUnsavedCalls, saveCallRecord, saveOnPageHide, type SaveDeps } from '@/lib/ruby-call/post-call-save';
import type { CallEndReason, CallTurn } from '@/lib/ruby-call/webrtc-call';
import { postSurveyCall, surveyCallSaved } from '@/lib/ruby-survey-api';

const STORE_KEY = 'ruby_unsaved_survey_calls';

export interface SurveySession {
  token: string;
  sessionId: string;
  turns: CallTurn[];
  startedAt: number;
  endedAt: number;
  reason: CallEndReason | 'page_closed' | 'time_up';
  recording?: RecordingSummary | null;
}

export function buildSurveyCallRecord(s: SurveySession): Record<string, unknown> {
  return {
    purpose: 'survey',
    token: s.token,
    call_session_id: s.sessionId,
    reason: s.reason,
    started_at: new Date(s.startedAt).toISOString(),
    ended_at: new Date(s.endedAt).toISOString(),
    turns: s.turns.filter((t) => t.text.trim())
      .map((t) => ({ role: t.role, text: t.text.trim(), start_ms: t.start_ms, end_ms: t.end_ms })),
    // The audio's uploaded parts (hashes only), like a sales call record.
    recording: s.recording ?? null,
  };
}

export const surveySaveDeps: SaveDeps = {
  save: postSurveyCall,
  alreadySaved: surveyCallSaved,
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

/** Sessions already sent from this page: one save per session id. */
const sent = new Set<string>();
const first = (record: Record<string, unknown>) => {
  const id = String(record.call_session_id ?? '');
  if (!id) return true;
  if (sent.has(id)) return false;
  sent.add(id);
  return true;
};

export const saveSurveyCall = async (owner: string, record: Record<string, unknown>, deps: SaveDeps = surveySaveDeps) => (
  first(record) ? saveCallRecord(owner, record, deps) : false
);
export const saveSurveyCallOnPageHide = (owner: string, record: Record<string, unknown>) => {
  if (first(record)) saveOnPageHide(owner, record, surveySaveDeps);
};
export const retrySurveyCalls = (owner: string) => retryUnsavedCalls(owner, surveySaveDeps);
