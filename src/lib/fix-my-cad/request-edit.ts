/**
 * Changing one line of the original request (piece, metal, dimensions, weight
 * asked, their words), by the user's own Save or their Yes on Ruby's card. Only
 * real values: a piece must be one of the site's jewelry types, a metal one on
 * the site's metal list, a weight a number of grams within the form's limits.
 * Dimensions are any text (the form has no size field; owner 2026-12-10). An edit is kept in draft.edits and is also one item on the
 * change list Send carries ("Metal: 14K Yellow Gold -> 18K White Gold").
 */
import { METAL_ALLOYS, findAlloy } from '@/lib/metal-weight/alloys';
import { isTargetGrams } from '@/lib/metal-weight/weight';
import { CAD_JEWELRY_TYPES } from '@/lib/ring-cad-nurbs-api';
import type { RequestFacts } from './facts';
import { newId } from './id';
import type { FixChange, FixDraft } from './storage';

export type EditField = 'pieceType' | 'metal' | 'dimensions' | 'weightAsked' | 'words';
export const EDIT_FIELDS: readonly EditField[] = ['pieceType', 'metal', 'dimensions', 'weightAsked', 'words'];

export const FIELD_LABEL: Record<EditField, string> = {
  pieceType: 'Piece', metal: 'Metal', dimensions: 'Dimensions', weightAsked: 'Weight', words: 'Words',
};

/** Ruby's field names (the service's propose_request_edit enum). */
export const RUBY_FIELD: Record<string, EditField> = {
  metal: 'metal', piece: 'pieceType', dimensions: 'dimensions', weight: 'weightAsked', words: 'words',
};

/** Every metal the request may name: the site's metal list, as the form shows it. */
export const METAL_OPTIONS: readonly string[] = METAL_ALLOYS.map((a) => a.name);

/** Every piece type the request may name: the Image-to-CAD jewelry types. */
export const PIECE_OPTIONS: readonly string[] = CAD_JEWELRY_TYPES.map((t) => t.label);

/** A metal name as the screen shows it: nickel is the usual white gold, so "(nickel)" is left off. Display only. */
export const metalShown = (text: string) => (text ?? '').replace(/ \(nickel\)/gi, '');

const MAX_DIMENSIONS = 200;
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
    return alloy ? { ok: true, value: alloy.name } : { ok: false, error: 'Not on the metal list.', options: METAL_OPTIONS };
  }
  if (field === 'pieceType') {
    const type = CAD_JEWELRY_TYPES.find((t) => t.label.toLowerCase() === text.toLowerCase() || t.value === text.toLowerCase());
    return type ? { ok: true, value: type.label } : { ok: false, error: 'Not on the piece list.', options: PIECE_OPTIONS };
  }
  if (field === 'weightAsked') {
    const match = /^(\d+(?:[.,]\d+)?)\s*(?:g|grams?)?$/i.exec(text);
    const grams = match ? Number(match[1].replace(',', '.')) : NaN;
    if (!isTargetGrams(grams)) return { ok: false, error: 'Grams, 0.01 to 10000.' };
    return { ok: true, value: `${grams} g${toleranceOf(facts.weightAsked)}` };
  }
  const max = field === 'dimensions' ? MAX_DIMENSIONS : MAX_WORDS;
  if (!text) return { ok: false, error: 'Nothing to save.' };
  if (text.length > max) return { ok: false, error: `Max ${max} characters.` };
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
