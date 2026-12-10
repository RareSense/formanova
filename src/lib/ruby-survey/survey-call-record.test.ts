import { describe, expect, it, vi } from 'vitest';
import type { SaveDeps } from '@/lib/ruby-call/post-call-save';
import { buildSurveyCallRecord, saveSurveyCall } from './survey-call-record';

vi.mock('@/lib/ruby-survey-api', () => ({ postSurveyCall: vi.fn(), surveyCallSaved: vi.fn() }));

function memoryDeps(save: SaveDeps['save']): SaveDeps & { kept: () => string | null } {
  let value: string | null = null;
  const store = { getItem: () => value, setItem: (_: string, v: string) => { value = v; }, removeItem: () => { value = null; } } as unknown as Storage;
  return { save, sleep: async () => {}, storage: () => store, kept: () => value };
}

describe('saving a survey call', () => {
  it('builds the record: token, words, times and recording hashes only', () => {
    const rec = buildSurveyCallRecord({
      token: 'tok', sessionId: 's1', startedAt: 0, endedAt: 60_000, reason: 'time_up',
      turns: [{ role: 'ruby', text: ' Hi ', start_ms: 0, end_ms: 5 }, { role: 'client', text: '  ', start_ms: null, end_ms: null }],
      recording: { mime: 'audio/webm', final_sha256: null, parts: [] } as never,
    });
    expect(rec).toEqual({
      purpose: 'survey', token: 'tok', call_session_id: 's1', reason: 'time_up', started_at: '1970-01-01T00:00:00.000Z',
      ended_at: '1970-01-01T00:01:00.000Z', turns: [{ role: 'ruby', text: 'Hi', start_ms: 0, end_ms: 5 }],
      recording: { mime: 'audio/webm', final_sha256: null, parts: [] },
    });
  });

  it('keeps the call on the device until the server has it, and sends each session once', async () => {
    let fail = true;
    const save = vi.fn(async () => { if (fail) throw new Error('down'); });
    const deps = memoryDeps(save);
    expect(await saveSurveyCall('u1', { call_session_id: 'a1' }, deps)).toBe(false);
    expect(deps.kept()).toContain('a1');
    fail = false;
    expect(await saveSurveyCall('u1', { call_session_id: 'a1' }, deps)).toBe(false); // already sent from this page
    expect(await saveSurveyCall('u1', { call_session_id: 'b2' }, deps)).toBe(true);
    expect(save).toHaveBeenCalledTimes(4);
  });
});
