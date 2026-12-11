/**
 * One saved survey call for the admin: the survey_post_call run's input (the words, recording, token) and its
 * save step's output (campaign, person, per-question answers, summary, and for Ruby Studio key points and team notes;
 * a free call has no answers). Pure parsing; nothing is fetched here.
 */
import type { SurveyCampaign } from '@/lib/ruby-survey/campaign';
import type { AdminGenerationDetail } from '@/lib/admin-generations-api';
import { recordingOf, type AdminCallTurn, type RecordingRef } from '@/lib/ruby-call/admin-calls';

export type AnswerStatus = 'answered' | 'partly' | 'not_asked';

export interface SurveyAnswer {
  questionId: string;
  question: string;
  status: AnswerStatus;
  answer: string;
}

export interface SurveyCallRow {
  workflowId: string;
  status: string;
  campaignId: string | null;
  inviteId: string | null;
  personName: string | null;
  accountEmail: string;
  startedAt: string;
  durationSeconds: number | null;
  reason: string | null;
  turns: AdminCallTurn[];
  answers: SurveyAnswer[];
  summary: string | null;
  /** Ruby Studio: 'free' = no questions (a conversation that followed the prompt); older saves say nothing = survey. */
  kind: 'survey' | 'free';
  keyPoints: string[];
  teamNotes: string[];
  recording: RecordingRef | null;
  /** The link it came through; names the campaign when the save step did not finish. */
  token: string | null;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.map(text).filter(Boolean) : []);
const STATUSES: AnswerStatus[] = ['answered', 'partly', 'not_asked'];

/** The save step's result, wherever GraphFlow put it ({result: ...} or the bare object). */
function saved(detail: AdminGenerationDetail): Record<string, unknown> {
  for (const step of [...(detail.steps ?? [])].reverse()) {
    const out = obj(step.output);
    const result = obj(out.result);
    if ('campaign_id' in result) return result;
    if ('campaign_id' in out) return out;
  }
  return {};
}

export function surveyCallFromDetail(detail: AdminGenerationDetail): SurveyCallRow {
  const raw = obj(detail.input_payload);
  const input = Object.keys(obj(raw.payload)).length ? obj(raw.payload) : raw;
  const out = saved(detail);
  const turns = (Array.isArray(input.turns) ? input.turns : [])
    .map(obj)
    .filter((t) => (t.role === 'ruby' || t.role === 'client') && text(t.text))
    .map((t) => ({ role: t.role as 'ruby' | 'client', text: text(t.text), ...(typeof t.start_ms === 'number' ? { start_ms: t.start_ms } : {}) }));
  const started = Date.parse(text(input.started_at));
  const ended = Date.parse(text(input.ended_at));
  const answers = (Array.isArray(out.answers) ? out.answers : []).map(obj).map((a) => ({
    questionId: text(a.question_id),
    question: text(a.question),
    status: STATUSES.includes(a.status as AnswerStatus) ? a.status as AnswerStatus : 'not_asked',
    answer: text(a.answer),
  })).filter((a) => a.questionId);
  return {
    workflowId: detail.workflow_id,
    status: detail.status,
    campaignId: text(out.campaign_id) || null,
    inviteId: text(out.invite_id) || null,
    personName: text(out.person_name) || null,
    accountEmail: detail.user_email ?? '',
    startedAt: text(input.started_at) || detail.created_at,
    durationSeconds: Number.isFinite(started) && Number.isFinite(ended) && ended >= started ? Math.round((ended - started) / 1000) : null,
    reason: text(input.reason) || null,
    turns,
    answers,
    summary: text(out.summary) || null,
    kind: out.call_kind === 'free' ? 'free' : 'survey',
    keyPoints: texts(out.key_points),
    teamNotes: texts(out.team_notes),
    recording: recordingOf(input.recording),
    token: text(input.token) || null,
  };
}

/** The calls of one campaign, and of one person in it ('general' = the general link). */
export function callsFor(rows: SurveyCallRow[], campaignId: string, inviteId?: string | 'general'): SurveyCallRow[] {
  return rows.filter((r) => r.campaignId === campaignId
    && (inviteId === undefined || (inviteId === 'general' ? r.inviteId === null : r.inviteId === inviteId)));
}

/** Fills campaign and person from the link token for calls whose save step did not say (a failed run). */
export function attribute(rows: SurveyCallRow[], campaigns: SurveyCampaign[]): SurveyCallRow[] {
  const byToken = new Map<string, { campaignId: string; inviteId: string | null; name: string | null }>();
  for (const c of campaigns) {
    byToken.set(c.link_token, { campaignId: c.id, inviteId: null, name: null });
    for (const i of c.invites) byToken.set(i.token, { campaignId: c.id, inviteId: i.id, name: i.name || null });
  }
  return rows.map((r) => {
    if (r.campaignId || !r.token || !byToken.has(r.token)) return r;
    const hit = byToken.get(r.token);
    return { ...r, campaignId: hit.campaignId, inviteId: hit.inviteId, personName: r.personName ?? hit.name };
  });
}
