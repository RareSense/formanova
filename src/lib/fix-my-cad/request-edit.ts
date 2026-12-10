/**
 * Changing one line of the original request (metal, size, weight asked, their
 * words), by the user's own Save or their Yes on Ruby's card. Only real values:
 * a metal must be one on the site's metal list, a weight a number of grams within
 * the form's limits. An edit is kept in draft.edits and is also one item on the
 * change list Send carries ("Metal: 14K Yellow Gold -> 18K White Gold").
 */
import { METAL_ALLOYS, findAlloy } from '@/lib/metal-weight/alloys';
import { isTargetGrams } from '@/lib/metal-weight/weight';
import type { RequestFacts } from './facts';
import { newId } from './id';
import type { FixChange, FixDraft } from './storage';

export type EditField = 'metal' | 'size' | 'weightAsked' | 'words';
export const EDIT_FIELDS: readonly EditField[] = ['metal', 'size', 'weightAsked', 'words'];

export const FIELD_LABEL: Record<EditField, string> = {
  metal: 'Metal', size: 'Size', weightAsked: 'Weight asked', words: 'Your words',
};

/** Ruby's field names (the service's propose_request_edit enum). */
export const RUBY_FIELD: Record<string, EditField> = { metal: 'metal', size: 'size', weight: 'weightAsked', words: 'words' };

/** Every metal the request may name: the site's metal list, as the form shows it. */
export const METAL_OPTIONS: readonly string[] = METAL_ALLOYS.map((a) => a.name);

const MAX_SIZE = 40;
const MAX_WORDS = 1500;

export type EditReading = { ok: true; value: string } | { ok: false; error: string; options?: readonly string[] };

/** The metal list entry for a name, label or id; null when it is not on the list. */
export function metalNamed(text: string | null | undefined) {
  const wanted = (text ?? '').trim().toLowerCase();
  if (!wanted) return null;
  return METAL_ALLOYS.find((a) => a.name.toLowerCase() === wanted || a.label.toLowerCase() === wanted) ?? findAlloy(wanted);
}

/** The tolerance the user first asked for, e.g. " (+/- 10%)", kept with a new weight. */
const toleranceOf = (weightAsked: string) => / \(\+\/- [\d.]+%\)$/.exec(weightAsked)?.[0] ?? '';

/** The value as it will be stored, or why it cannot be. */
export function readEdit(field: EditField, raw: string, facts: RequestFacts): EditReading {
  const text = (raw ?? '').trim();
  if (field === 'metal') {
    const alloy = metalNamed(text);
    return alloy ? { ok: true, value: alloy.name } : { ok: false, error: 'That metal is not on the list.', options: METAL_OPTIONS };
  }
  if (field === 'weightAsked') {
    const match = /^(\d+(?:[.,]\d+)?)\s*(?:g|grams?)?$/i.exec(text);
    const grams = match ? Number(match[1].replace(',', '.')) : NaN;
    if (!isTargetGrams(grams)) return { ok: false, error: 'The weight must be a number of grams, from 0.01 to 10000.' };
    return { ok: true, value: `${grams} g${toleranceOf(facts.weightAsked)}` };
  }
  const max = field === 'size' ? MAX_SIZE : MAX_WORDS;
  if (!text) return { ok: false, error: 'There is nothing to change it to.' };
  if (text.length > max) return { ok: false, error: `That is longer than ${max} characters.` };
  return { ok: true, value: text };
}

const short = (text: string) => (text.length > 120 ? `${text.slice(0, 117)}...` : text);

/** The line on the change list and on Ruby's card. */
export function editLine(field: EditField, was: string, now: string): string {
  const label = FIELD_LABEL[field];
  if (field === 'words') return `${label}: "${short(was)}" -> "${short(now)}"`;
  return was ? `${label}: ${was} -> ${now}` : `${label}: ${now} (added)`;
}

/** Stores the edit and its one change. Back to the original: the edit and its change go. */
export function applyEdit(draft: FixDraft, field: EditField, value: string, facts: RequestFacts, id: () => string = newId): FixDraft {
  const changes = draft.changes.filter((c) => c.field !== field);
  const edits = { ...draft.edits };
  if (value === facts[field]) {
    delete edits[field];
    return { ...draft, edits, changes };
  }
  edits[field] = value;
  const change: FixChange = { id: id(), text: editLine(field, facts[field], value), marks: [], picture: null, source: 'words', field };
  return { ...draft, edits, changes: [...changes, change] };
}

/** Removes a change; an edit's change takes its edit with it, so the line shows the original again. */
export function removeChange(draft: FixDraft, id: string): FixDraft {
  const gone = draft.changes.find((c) => c.id === id);
  const edits = { ...draft.edits };
  if (gone?.field) delete edits[gone.field];
  return { ...draft, edits, changes: draft.changes.filter((c) => c.id !== id) };
}
