/**
 * A Ruby Studio call (owner 2026-12-11; a survey is the kind with questions) as the admin edits it (Ruby repo docs/SURVEY_DESIGN.md). Pure helpers only: no requests.
 * Field names match Ruby's schema (app/survey/schemas.py) so the object is sent as it is.
 */

export interface SurveyQuestion {
  id: string;
  text: string;
  /** Must ask, or optional (asked only if time allows). */
  must: boolean;
  /** Its group (section), 1, 2, 3 ...; Ruby goes group by group. */
  group: number;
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

/** Ruby Studio switches. Missing (older saved calls) = the defaults, which are what every call did before. */
export interface CallAbilities {
  /** Show things on the side of their screen. */
  show: boolean;
  /** Answer FormaNova questions from the support facts. */
  answer_formanova: boolean;
  /** Hang up herself after her goodbye. */
  end_call: boolean;
  /** Take notes for the team (saved with the call). */
  notes: boolean;
}

export const DEFAULT_ABILITIES: CallAbilities = { show: true, answer_formanova: false, end_call: true, notes: true };

/** The four switches, with the admin's labels and one-line hints, in order. */
export const ABILITY_FIELDS: { key: keyof CallAbilities; label: string; hint: string }[] = [
  { key: 'show', label: 'Show things on screen', hint: 'Lists and recaps beside the call.' },
  { key: 'answer_formanova', label: 'Answer FormaNova questions', hint: 'Off: she notes them for the team.' },
  { key: 'end_call', label: 'End the call herself', hint: 'Off: they hang up.' },
  { key: 'notes', label: 'Take notes for the team', hint: 'Saved with the call.' },
];

export interface SurveyCampaign {
  id: string;
  name: string;
  /** "What she does": the main prompt (Ruby's field name stays goal). */
  goal: string;
  /** "Personality": tone, pace, what to dig into. Wins over her own guess. Never read out. Owner 2026-12-11. */
  style?: string;
  abilities?: CallAbilities;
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
    id: newSurveyId('cmp'), name: '', goal: '', style: '', abilities: { ...DEFAULT_ABILITIES }, questions: [], language: 'en', max_minutes: 10,
    status: 'active', link_token: newToken(), invites: [],
  };
}

/** The call's switches, defaults filled in for anything missing. */
export function abilitiesOf(c: Pick<SurveyCampaign, 'abilities'>): CallAbilities {
  const a = c.abilities ?? ({} as Partial<CallAbilities>);
  return Object.fromEntries(Object.entries(DEFAULT_ABILITIES).map(([k, d]) => [k, typeof a[k] === 'boolean' ? a[k] : d])) as unknown as CallAbilities;
}

/** No questions: a free conversation that follows "What she does". */
export const isFreeCall = (c: Pick<SurveyCampaign, 'questions'>): boolean => c.questions.length === 0;

export function blankQuestion(group = 1): SurveyQuestion {
  return { id: newSurveyId('q'), text: '', must: true, group };
}

/** The questions by group, in order, each with its place in the whole list. */
export function groupsOf(list: SurveyQuestion[]): { group: number; items: { q: SurveyQuestion; index: number }[] }[] {
  const out: { group: number; items: { q: SurveyQuestion; index: number }[] }[] = [];
  list.forEach((q, index) => {
    const g = q.group || 1;
    const last = out[out.length - 1];
    if (last && last.group === g) last.items.push({ q, index });
    else out.push({ group: g, items: [{ q, index }] });
  });
  return out;
}

/** Groups numbered 1, 2, 3 ... in the order they appear (after a group was emptied or added). */
export function renumberGroups(list: SurveyQuestion[]): SurveyQuestion[] {
  const map = new Map<number, number>();
  return list.map((q) => {
    if (!map.has(q.group || 1)) map.set(q.group || 1, map.size + 1);
    return { ...q, group: map.get(q.group || 1) };
  });
}

/** A new question at the end of a group (a new group when group is past the last). */
export function addQuestion(list: SurveyQuestion[], group: number): SurveyQuestion[] {
  const lastIndex = list.reduce((at, q, i) => (q.group === group ? i : at), -1);
  const next = [...list];
  next.splice(lastIndex === -1 ? list.length : lastIndex + 1, 0, blankQuestion(group));
  return next;
}

export function blankInvite(): SurveyInvite {
  return { id: newSurveyId('inv'), name: '', role: '', context: '', extra_questions: [], avoid: '', token: newToken(), status: 'active' };
}

/** The participant's address for a token. */
export function talkLink(token: string, origin: string = window.location.origin): string {
  return `${origin.replace(/\/+$/, '')}/survey/${token}`;
}

/** What still stops a save, in short words; empty when it can be saved. */
export function campaignProblems(c: SurveyCampaign): string[] {
  const out: string[] = [];
  if (!c.name.trim()) out.push('Add a name');
  if (!c.goal.trim()) out.push('Add what she does');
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
    style: (c.style ?? '').trim(),
    abilities: abilitiesOf(c),
    questions: renumberGroups(c.questions.map((q) => ({ ...q, text: q.text.trim() }))),
    invites: c.invites.map((i) => ({
      ...i, name: i.name.trim(), role: i.role.trim(), context: i.context.trim(), avoid: i.avoid.trim(),
      extra_questions: i.extra_questions.map((q) => q.trim()).filter(Boolean),
    })),
  };
}

/** Moves a question up (-1) or down (+1) inside its group; out of the group leaves the list as it was. */
export function moveQuestion(list: SurveyQuestion[], index: number, step: -1 | 1): SurveyQuestion[] {
  const to = index + step;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length || list[to].group !== list[index].group) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/**
 * Moves a question one place up (-1) or down (+1). At the edge of its section it joins the next section instead
 * (keyboard reorder that can cross sections); sections are renumbered after.
 */
export function stepQuestion(list: SurveyQuestion[], index: number, step: -1 | 1): SurveyQuestion[] {
  const to = index + step;
  if (index < 0 || index >= list.length) return list;
  const q = list[index];
  if (to >= 0 && to < list.length && list[to].group === q.group) return moveQuestion(list, index, step);
  if (to < 0 || to >= list.length) return list;
  return renumberGroups(list.map((x, n) => (n === index ? { ...x, group: list[to].group } : x)));
}

/** Drag and drop: the question at `from` takes the place of the one at `to`, and joins its section. */
export function dropQuestion(list: SurveyQuestion[], from: number, to: number): SurveyQuestion[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [q] = next.splice(from, 1);
  next.splice(to, 0, { ...q, group: list[to].group });
  return renumberGroups(next);
}

/** Moves a question to the end of a section (a new section when `group` is past the last). */
export function moveToGroup(list: SurveyQuestion[], index: number, group: number): SurveyQuestion[] {
  if (index < 0 || index >= list.length) return list;
  const q = { ...list[index], group };
  const rest = list.filter((_, n) => n !== index);
  const last = rest.reduce((at, x, n) => (x.group === group ? n : at), -1);
  rest.splice(last === -1 ? rest.length : last + 1, 0, q);
  return renumberGroups(rest);
}
