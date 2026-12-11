import { afterEach, describe, expect, it, vi } from 'vitest';

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { getAdminGenerationDetail, listAdminGenerations } from '@/lib/admin-generations-api';
import { blankCampaign } from '@/lib/ruby-survey/campaign';
import {
  listCampaigns, listSurveyCalls, openSurvey, parseOpen, postSurveyCall, saveCampaign, startSurveySession, surveyCallSaved,
  SURVEY_POST_CALL_WORKFLOW,
} from './ruby-survey-api';

vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/admin-generations-api', () => ({ listAdminGenerations: vi.fn(), getAdminGenerationDetail: vi.fn() }));

const fetchMock = vi.mocked(authenticatedFetch);
const json = (data: unknown, ok = true, status = 200) => ({ ok, status, json: async () => data }) as Response;

/** start -> status completed -> result. */
function run(result: unknown) {
  fetchMock
    .mockResolvedValueOnce(json({ workflow_id: 'wf-1' }))
    .mockResolvedValueOnce(json({ runtime: { state: 'completed' } }))
    .mockResolvedValueOnce(json(result));
}
const started = (i = 0) => ({ url: fetchMock.mock.calls[i][0], body: JSON.parse(fetchMock.mock.calls[i][1]!.body as string) });

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

describe('survey API through the backend', () => {
  it('lists campaigns with the admin workflow', async () => {
    run({ admin: [{ result: { campaigns: [{ id: 'cmp_1', name: 'A' }] } }] });
    expect(await listCampaigns()).toEqual([{ id: 'cmp_1', name: 'A' }]);
    expect(started()).toEqual({ url: '/api/run/state/survey_admin', body: { payload: { action: 'list' }, return_nodes: ['admin'] } });
  });

  it('saves the whole campaign trimmed, and answers with what Ruby stored', async () => {
    const c = { ...blankCampaign(), name: ' Q4 ', goal: ' learn ' };
    run({ admin: { result: { campaign: { ...c, name: 'Q4', updated_at: 'now' } } } });
    expect((await saveCampaign(c)).updated_at).toBe('now');
    const body = started().body;
    expect(body.payload.action).toBe('save');
    expect(body.payload.campaign).toMatchObject({ name: 'Q4', goal: 'learn', link_token: c.link_token });
  });

  it('a refused admin run is an error, never an empty list', async () => {
    fetchMock.mockResolvedValueOnce(json({ detail: 'no' }, false, 403));
    await expect(listCampaigns()).rejects.toThrow();
  });

  it('opens a link with only the token', async () => {
    run({ open: { result: { found: true, person_name: 'Sam', language: 'fr', max_minutes: 8 } } });
    expect(await openSurvey('tok')).toEqual({ found: true, closed: false, personName: 'Sam', language: 'fr', maxMinutes: 8 });
    expect(started()).toEqual({ url: '/api/run/state/survey_open', body: { payload: { token: 'tok' }, return_nodes: ['open'] } });
  });

  it('an unknown link reads as not found', () => {
    expect(parseOpen({ result: { found: false } })).toMatchObject({ found: false, closed: false, personName: null });
    expect(parseOpen({ result: { found: false, closed: true } })).toMatchObject({ found: false, closed: true });
    expect(() => parseOpen({})).toThrow();
  });

  it('starts the call session with the token and reports the run id for the recording', async () => {
    run({ session: { result: { sdp: 'answer', greeting: 'Hi' } } });
    const onRun = vi.fn();
    expect(await startSurveySession({ token: 't', sdp: 'offer', language: 'en', callSessionId: 's1', onRun })).toEqual({ sdp: 'answer', greeting: 'Hi' });
    expect(started().body.payload).toEqual({ token: 't', sdp: 'offer', language: 'en', call_session_id: 's1' });
    expect(onRun).toHaveBeenCalledWith('wf-1');
  });

  it('saves a call as a survey_post_call run with keepalive when it fits', async () => {
    fetchMock.mockResolvedValueOnce(json({ workflow_id: 'wf-2' }));
    await postSurveyCall({ call_session_id: 's1', turns: [] });
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/run/state/${SURVEY_POST_CALL_WORKFLOW}`);
    expect(fetchMock.mock.calls[0][1]!.keepalive).toBe(true);
    expect(started().body.return_nodes).toEqual(['save']);
    fetchMock.mockResolvedValueOnce(json({}, false, 500));
    await expect(postSurveyCall({ call_session_id: 's1' })).rejects.toThrow('survey_call_not_saved');
  });

  it('knows a call the server already has', async () => {
    fetchMock.mockResolvedValueOnce(json({ workflows: [{ status: 'completed', input: { call_session_id: 's1' } }] }));
    expect(await surveyCallSaved({ call_session_id: 's1' })).toBe(true);
    fetchMock.mockResolvedValueOnce(json({ workflows: [{ status: 'failed', input: { call_session_id: 's1' } }] }));
    expect(await surveyCallSaved({ call_session_id: 's1' })).toBe(false);
  });

  it('dev mode posts to the local Ruby service, never the backend', async () => {
    vi.stubEnv('VITE_RUBY_DEV_URL', 'http://127.0.0.1:8720/');
    const raw = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ found: false }));
    expect((await openSurvey('t')).found).toBe(false);
    expect(raw.mock.calls[0][0]).toBe('http://127.0.0.1:8720/dev/survey-open');
    await postSurveyCall({ call_session_id: 's' });
    expect(fetchMock).not.toHaveBeenCalled();
    raw.mockRestore();
  });

  it('lists saved calls newest first, skipping one that fails to load', async () => {
    vi.mocked(listAdminGenerations).mockResolvedValue({ items: [{ workflow_id: 'a' }, { workflow_id: 'b' }, { workflow_id: 'c' }], total: 3, limit: 100, offset: 0 } as never);
    const detail = (id: string, at: string) => ({ workflow_id: id, status: 'completed', user_email: 'p@x.com', created_at: at,
      input_payload: { payload: { token: 't', started_at: at, turns: [] } }, steps: [] });
    vi.mocked(getAdminGenerationDetail).mockImplementation(async (id) => {
      if (id === 'b') throw new Error('gone');
      return detail(id, id === 'a' ? '2026-12-01T00:00:00Z' : '2026-12-02T00:00:00Z') as never;
    });
    const rows = await listSurveyCalls();
    expect(rows.map((r) => r.workflowId)).toEqual(['c', 'a']);
    expect(vi.mocked(listAdminGenerations).mock.calls[0][0]).toMatchObject({ workflow_name: 'survey_post_call', supervised: false });
  });
});
