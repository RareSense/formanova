/**
 * Ruby survey calls through the backend (Ruby repo docs/SURVEY_DESIGN.md). Four workflows, each one Ruby tool:
 * the admin's campaigns, the participant's link check, the call session and the call save. Every request goes
 * through authenticatedFetch (/api/run/state/...), polled like the Improve My CAD tools; dev mode
 * (VITE_RUBY_DEV_URL) posts to the local Ruby service instead.
 *
 * Polling contract (AI_RULES §5), shared with runFixTool: start /api/run/state/<workflow>, status /api/status/<id>,
 * result /api/result/<id>, every 700 ms, 60 s timeout, terminal = completed | failed, 3 transient 404s, 5 poll errors,
 * cancelled with the call (one short run per action), parsed by the functions below.
 */
import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { getAdminGenerationDetail, listAdminGenerations } from '@/lib/admin-generations-api';
import { runFixTool } from '@/lib/fix-my-cad/fix-call-api';
import { inBatches } from '@/lib/ruby-call/admin-calls';
import { findWithKey, isRubyDevMode, parseVoiceSessionResult } from '@/lib/ruby-call/sales-call-api';
import type { SessionAnswer } from '@/lib/ruby-call/webrtc-call';
import { forSave, type SurveyCampaign } from '@/lib/ruby-survey/campaign';
import { surveyCallFromDetail, type SurveyCallRow } from '@/lib/ruby-survey/survey-calls';

export const SURVEY_ADMIN_WORKFLOW = 'survey_admin';
export const SURVEY_OPEN_WORKFLOW = 'survey_open';
export const SURVEY_SESSION_WORKFLOW = 'survey_voice_session';
export const SURVEY_POST_CALL_WORKFLOW = 'survey_post_call';
const LIST_LIMIT = 100;
const DETAIL_CONCURRENCY = 6;

function fail(code: string): never {
  throw new Error(code);
}

export function parseCampaigns(data: unknown): SurveyCampaign[] {
  const node = findWithKey(data, 'campaigns');
  if (!node || !Array.isArray(node.campaigns)) fail('survey_list_failed');
  return node.campaigns as SurveyCampaign[];
}

export function parseSavedCampaign(data: unknown): SurveyCampaign {
  const node = findWithKey(data, 'campaign');
  if (!node || !node.campaign || typeof node.campaign !== 'object') fail('survey_save_failed');
  return node.campaign as SurveyCampaign;
}

export interface SurveyOpen {
  found: boolean;
  /** A real link whose survey or person is closed: the page says so politely. */
  closed: boolean;
  personName: string | null;
  language: string;
  maxMinutes: number;
}

export function parseOpen(data: unknown): SurveyOpen {
  const node = findWithKey(data, 'found');
  if (!node) fail('survey_open_failed');
  if (node.found !== true) return { found: false, closed: node.closed === true, personName: null, language: 'en', maxMinutes: 10 };
  const minutes = Number(node.max_minutes);
  return {
    found: true,
    closed: false,
    personName: typeof node.person_name === 'string' && node.person_name.trim() ? node.person_name.trim() : null,
    language: typeof node.language === 'string' && node.language ? node.language : 'en',
    maxMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : 10,
  };
}

/** All campaigns (admin only: Ruby refuses anyone else). */
export function listCampaigns(): Promise<SurveyCampaign[]> {
  return runFixTool(SURVEY_ADMIN_WORKFLOW, '/dev/survey-admin', { action: 'list' }, 'admin', parseCampaigns);
}

/** Saves the whole campaign, links included; answers with what Ruby stored. */
export function saveCampaign(campaign: SurveyCampaign): Promise<SurveyCampaign> {
  return runFixTool(SURVEY_ADMIN_WORKFLOW, '/dev/survey-admin', { action: 'save', campaign: forSave(campaign) }, 'admin', parseSavedCampaign);
}

/** What a link opens: only the greeting bits, never the brief. */
export function openSurvey(token: string): Promise<SurveyOpen> {
  return runFixTool(SURVEY_OPEN_WORKFLOW, '/dev/survey-open', { token }, 'open', parseOpen);
}

export function startSurveySession(args: {
  token: string; sdp: string; language: string; callSessionId: string; onRun?: (workflowId: string) => void;
}): Promise<SessionAnswer> {
  const payload = { token: args.token, sdp: args.sdp, language: args.language, call_session_id: args.callSessionId };
  return runFixTool(SURVEY_SESSION_WORKFLOW, '/dev/survey-voice-session', payload, 'session', parseVoiceSessionResult, args.onRun);
}

/** Browsers refuse a keepalive request over 64 KB; under it the save survives a reload. */
const KEEPALIVE_LIMIT = 60_000;

/** Starts the save run; its stored input is the call record. */
export async function postSurveyCall(payload: Record<string, unknown>, opts: { keepalive?: boolean } = {}): Promise<void> {
  if (isRubyDevMode()) return; // the local Ruby service keeps no calls
  const body = JSON.stringify({ payload, return_nodes: ['save'] });
  const res = await authenticatedFetch(`/api/run/state/${SURVEY_POST_CALL_WORKFLOW}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: opts.keepalive ?? body.length < KEEPALIVE_LIMIT,
  });
  if (!res.ok) fail('survey_call_not_saved');
}

/** Whether the server already has this call (a reload before the answer came back). */
export async function surveyCallSaved(payload: Record<string, unknown>): Promise<boolean> {
  const id = payload.call_session_id;
  if (isRubyDevMode() || typeof id !== 'string' || !id) return false;
  const res = await authenticatedFetch(`/api/history/workflows/me?workflow_name=${SURVEY_POST_CALL_WORKFLOW}&limit=20&offset=0`);
  if (!res.ok) return false;
  const data = await res.json();
  const runs = (Array.isArray(data) ? data : (data?.workflows ?? [])) as { status?: string; input?: Record<string, unknown> }[];
  return runs.some((r) => (r.status === 'running' || r.status === 'completed') && r.input?.call_session_id === id);
}

/** Every saved survey call, newest first (admin: read with the admin's own token). A call that fails to load is skipped. */
export async function listSurveyCalls(): Promise<SurveyCallRow[]> {
  const list = await listAdminGenerations({ workflow_name: SURVEY_POST_CALL_WORKFLOW, limit: LIST_LIMIT, supervised: false });
  const rows = await inBatches(list.items, DETAIL_CONCURRENCY, async (item) => {
    try {
      return surveyCallFromDetail(await getAdminGenerationDetail(item.workflow_id));
    } catch {
      return null;
    }
  });
  return rows.filter((r): r is SurveyCallRow => !!r).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
