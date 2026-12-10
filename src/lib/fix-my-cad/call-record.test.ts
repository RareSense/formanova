import { afterEach, describe, expect, it, vi } from 'vitest';

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { uploadToAzure } from '@/lib/microservices-api';
import {
  buildFixCallRecord, FIX_POST_CALL_WORKFLOW, fixCallSent, retryFixCalls, saveFixCall, saveFixCallOnPageHide,
} from './call-record';

vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/microservices-api', () => ({ uploadToAzure: vi.fn() }));
const fetchMock = vi.mocked(authenticatedFetch);

const record = (sessionId = 's1') => buildFixCallRecord({
  sessionId, assetId: 'ver-1', mode: 'voice', reason: 'user', startedAt: 1_000, endedAt: 61_000,
  turns: [{ role: 'client', text: ' thinner ', start_ms: 5, end_ms: 9 }, { role: 'ruby', text: '', start_ms: null, end_ms: null }],
  startIds: new Set(['old']),
  changes: [
    { id: 'old', text: 'a', source: 'words', marks: [], picture: null },
    { id: 'new', text: 'b', source: 'view', marks: [{} as never], picture: 'data:image/jpeg;base64,x' },
  ],
});

afterEach(() => { vi.resetAllMocks(); localStorage.clear(); });

describe('saving a fix call', () => {
  it('is tagged cad_fix, names the CAD and the changes, and carries no pictures', () => {
    expect(record()).toMatchObject({
      purpose: 'cad_fix', cad_asset_id: 'ver-1', call_session_id: 's1', mode: 'voice', reason: 'user',
      started_at: '1970-01-01T00:00:01.000Z', ended_at: '1970-01-01T00:01:01.000Z',
      turns: [{ role: 'client', text: 'thinner' }],
      changes: [{ n: 1, text: 'a', marks: 0, added_in_this_call: false }, { n: 2, text: 'b', marks: 1, added_in_this_call: true }],
    });
    expect(JSON.stringify(record())).not.toContain('data:image');
    expect(record()).not.toHaveProperty('lead');
  });

  it('links the improve run Submit started, and keeps marked pictures, edits and added photos by reference only', async () => {
    const { reference } = await import('./draft-api');
    vi.mocked(uploadToAzure).mockResolvedValue({ asset_id: 'img-1', sas_url: `https://x/artifacts/${'a'.repeat(64)}` } as never);
    await reference('data:image/jpeg;base64,x');
    const out = buildFixCallRecord({
      sessionId: 's9', assetId: 'ver-1', mode: 'voice', reason: 'user', startedAt: 0, endedAt: 1, turns: [], startIds: new Set(),
      changes: [{ id: 'c', text: 'thinner prong', source: 'view', marks: [{} as never], picture: 'data:image/jpeg;base64,x', note: 'this one' }],
      improveWorkflowId: 'state-improve-1', edits: { metal: '18K White Gold' },
      pictures: [{ id: 'p', src: 'data:image/jpeg;base64,x', note: 'like this' }, { id: 'q', src: 'data:image/jpeg;base64,notsaved', note: '' }],
      removedPhotos: [1],
    });
    expect(out).toMatchObject({
      improve_workflow_id: 'state-improve-1',
      changes: [{ text: 'thinner prong', comment: 'this one', image: { asset_id: 'img-1', sha256: 'a'.repeat(64) } }],
      edits: { metal: '18K White Gold' },
      pictures: [{ note: 'like this', image: { sha256: 'a'.repeat(64) } }, { note: '', image: null }],
      removed_photos: [1],
    });
    expect(JSON.stringify(out)).not.toContain('data:image');
    expect(record().improve_workflow_id).toBeNull();
  });

  it('carries the call recording like a sales call record, and null when there is none', () => {
    const recording = {
      mime: 'audio/webm', final_sha256: 'a'.repeat(64), parts: [{ seq: 0, sha256: 'b'.repeat(64), bytes: 9 }],
      duration_ms: 3000, audio_seen: true, failed_parts: 0,
    };
    const base = { sessionId: 's1', assetId: 'v', mode: 'voice' as const, reason: 'user' as const, startedAt: 0, endedAt: 1, turns: [], startIds: new Set<string>(), changes: [] };
    expect(buildFixCallRecord({ ...base, recording }).recording).toEqual(recording);
    expect(buildFixCallRecord(base).recording).toBeNull();
  });

  it('goes to its own workflow, never the sales one', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ workflow_id: 'w' }) } as Response);
    await expect(saveFixCall('u1', record())).resolves.toBe(true);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([`/api/run/state/${FIX_POST_CALL_WORKFLOW}`]);
    expect(FIX_POST_CALL_WORKFLOW).toBe('fix_cad_post_call');
  });

  it('keeps a failed save apart from sales calls and retries it later', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response);
    vi.useFakeTimers();
    const saving = saveFixCall('u1', record('s-failed'));
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    await expect(saving).resolves.toBe(false);
    expect(localStorage.getItem('ruby_unsaved_calls')).toBeNull(); // the sales retry must never see it
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ workflow_id: 'w' }) } as Response);
    await expect(retryFixCalls('u1')).resolves.toBe(1);
    expect(fetchMock.mock.calls.at(-1)![0]).toBe(`/api/run/state/${FIX_POST_CALL_WORKFLOW}`);
  });

  it('every save goes with keepalive when it fits, so a reload right after the call still sends it', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
    await saveFixCall('u1', record('s-keepalive'));
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', keepalive: true });
  });

  it('saves one conversation once: the end save and a page-hide save do not both go', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
    await expect(saveFixCall('u1', record('s-once'))).resolves.toBe(true);
    expect(fixCallSent('s-once')).toBe(true);
    saveFixCallOnPageHide('u1', record('s-once'));
    await expect(saveFixCall('u1', record('s-once'))).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a page hidden before the end save sends it with keepalive, and the end save then does not repeat it', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
    saveFixCallOnPageHide('u1', record('s-hide'));
    await expect(saveFixCall('u1', record('s-hide'))).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ keepalive: true });
  });

  it('a retry on the next visit asks the server first and does not save a call it already has', async () => {
    localStorage.setItem('ruby_unsaved_fix_calls', JSON.stringify([{ owner: 'u1', payload: record('s-there') }]));
    fetchMock.mockResolvedValue({ ok: true, json: async () => [{ status: 'completed', input: { call_session_id: 's-there' } }] } as Response);
    await expect(retryFixCalls('u1')).resolves.toBe(0);
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual([expect.stringContaining('/api/history/workflows/me?workflow_name=fix_cad_post_call')]);
    expect(localStorage.getItem('ruby_unsaved_fix_calls')).toBeNull();
  });
});
