/**
 * A Ruby survey campaign as the admin edits it (Ruby repo docs/SURVEY_DESIGN.md). Pure helpers only: no requests.
 * Field names match Ruby's schema (app/survey/schemas.py) so the object is sent as it is.
 */

export interface SurveyQuestion {
  id: string;
  text: string;
  /** Must ask, or optional (asked only if time allows). */
  must: boolean;
}

export interface SurveyInvite {
  id: string;
  name: string;
  role: string;
  context: string;
  extra_questions: string[];
  avoid: string;
  token: string;
  status: 'active' | 'paused';
}

export interface SurveyCampaign {
  id: string;
  name: string;
  goal: string;
  questions: SurveyQuestion[];
  language: string;
  max_minutes: number;
  status: 'active' | 'paused';
  link_token: string;
  invites: SurveyInvite[];
  updated_at?: string | null;
}

export const MIN_MINUTES = 1;
export const MAX_MINUTES = 30;
export const MAX_QUESTIONS = 20;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** 32 random bytes as base64url (43 characters): the unguessable part of a link. */
export function newToken(random: (bytes: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b)): string {
  const bytes = random(new Uint8Array(32));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const isToken = (value: string | undefined | null): value is string => typeof value === 'string' && TOKEN.test(value);

/** A short id for a campaign, question or invite (letters, digits, - and _ as Ruby allows). */
export function newSurveyId(prefix: string): string {
  return `${prefix}_${newToken().slice(0, 12)}`;
}

export function blankCampaign(): SurveyCampaign {
  return {
    id: newSurveyId('cmp'), name: '', goal: '', questions: [], language: 'en', max_minutes: 10,
    status: 'active', link_token: newToken(), invites: [],
  };
}

export function blankQuestion(): SurveyQuestion {
  return { id: newSurveyId('q'), text: '', must: true };
}

export function blankInvite(): SurveyInvite {
  return { id: newSurveyId('inv'), name: '', role: '', context: '', extra_questions: [], avoid: '', token: newToken(), status: 'active' };
}

/** The participant's address for a token. */
export function talkLink(token: string, origin: string = window.location.origin): string {
  return `${origin.replace(/\/+$/, '')}/talk/${token}`;
}

/** What still stops a save, in short words; empty when it can be saved. */
export function campaignProblems(c: SurveyCampaign): string[] {
  const out: string[] = [];
  if (!c.name.trim()) out.push('Add a name');
  if (!c.goal.trim()) out.push('Add a goal');
  if (c.questions.length > MAX_QUESTIONS) out.push(`At most ${MAX_QUESTIONS} questions`);
  if (c.questions.some((q) => !q.text.trim())) out.push('Fill or remove empty questions');
  if (!Number.isInteger(c.max_minutes) || c.max_minutes < MIN_MINUTES || c.max_minutes > MAX_MINUTES) {
    out.push(`Length ${MIN_MINUTES}-${MAX_MINUTES} min`);
  }
  if (!isToken(c.link_token) || c.invites.some((i) => !isToken(i.token))) out.push('Broken link');
  return out;
}

/** The campaign as Ruby takes it: trimmed text, empty extra questions dropped. */
export function forSave(c: SurveyCampaign): SurveyCampaign {
  return {
    ...c,
    name: c.name.trim(),
    goal: c.goal.trim(),
    questions: c.questions.map((q) => ({ ...q, text: q.text.trim() })),
    invites: c.invites.map((i) => ({
      ...i, name: i.name.trim(), role: i.role.trim(), context: i.context.trim(), avoid: i.avoid.trim(),
      extra_questions: i.extra_questions.map((q) => q.trim()).filter(Boolean),
    })),
  };
}

/** Moves a question up (-1) or down (+1); out of range leaves the list as it was. */
export function moveQuestion(list: SurveyQuestion[], index: number, step: -1 | 1): SurveyQuestion[] {
  const to = index + step;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
