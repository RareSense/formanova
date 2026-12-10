import { describe, expect, it } from 'vitest';

import type { RequestFacts } from './facts';
import {
  METAL_OPTIONS, applyEdit, editLine, readEdit, removeChange,
} from './request-edit';
import { EMPTY_DRAFT, type FixDraft } from './storage';

const FACTS: RequestFacts = {
  words: 'a pear ring', pieceType: 'Ring', size: '', metal: '14K Yellow Gold', weightAsked: '6 g (+/- 10%)', weightMade: '5.1 g',
};

describe('request edits: only real values', () => {
  it('lists the site metals by name, nothing else', () => {
    expect(METAL_OPTIONS).toContain('18K White Gold (nickel)');
    expect(METAL_OPTIONS).toContain('Sterling Silver 925');
    expect(METAL_OPTIONS).not.toContain('Copper');
  });

  it('takes a metal by its exact name or id, case aside, and refuses anything else with the options', () => {
    expect(readEdit('metal', '18k white gold (nickel)', FACTS)).toEqual({ ok: true, value: '18K White Gold (nickel)' });
    expect(readEdit('metal', 'au18r', FACTS)).toEqual({ ok: true, value: '18K Rose Gold' });
    const refused = readEdit('metal', 'white gold', FACTS);
    expect(refused.ok).toBe(false);
    expect(refused.ok === false && refused.options).toEqual(METAL_OPTIONS);
    expect(readEdit('metal', 'Copper', FACTS).ok).toBe(false);
  });

  it('reads a weight in grams within the form limits and keeps the asked tolerance', () => {
    expect(readEdit('weightAsked', '8', FACTS)).toEqual({ ok: true, value: '8 g (+/- 10%)' });
    expect(readEdit('weightAsked', '7.5 g', { ...FACTS, weightAsked: '' })).toEqual({ ok: true, value: '7.5 g' });
    expect(readEdit('weightAsked', 'heavy', FACTS).ok).toBe(false);
    expect(readEdit('weightAsked', '0', FACTS).ok).toBe(false);
    expect(readEdit('weightAsked', '20000', FACTS).ok).toBe(false);
  });

  it('takes size and words as written, trimmed, never empty or too long', () => {
    expect(readEdit('size', '  US 7 ', FACTS)).toEqual({ ok: true, value: 'US 7' });
    expect(readEdit('size', '', FACTS).ok).toBe(false);
    expect(readEdit('size', 'x'.repeat(41), FACTS).ok).toBe(false);
    expect(readEdit('words', 'a thinner pear ring', FACTS)).toEqual({ ok: true, value: 'a thinner pear ring' });
    expect(readEdit('words', 'x'.repeat(1501), FACTS).ok).toBe(false);
  });

  it('says a change as was -> now, and as added when nothing was given', () => {
    expect(editLine('metal', '14K Yellow Gold', '18K White Gold (nickel)')).toBe('Metal: 14K Yellow Gold -> 18K White Gold (nickel)');
    expect(editLine('size', '', 'US 7')).toBe('Size: US 7 (added)');
    expect(editLine('words', 'a pear ring', 'a thinner ring')).toBe('Your words: "a pear ring" -> "a thinner ring"');
  });
});

describe('request edits in the draft', () => {
  const draft: FixDraft = EMPTY_DRAFT;

  it('keeps the edit and adds one change to the list Send carries', () => {
    const next = applyEdit(draft, 'metal', '18K White Gold (nickel)', FACTS, () => 'c1');
    expect(next.edits.metal).toBe('18K White Gold (nickel)');
    expect(next.changes).toEqual([{
      id: 'c1', text: 'Metal: 14K Yellow Gold -> 18K White Gold (nickel)', marks: [], picture: null, source: 'words', field: 'metal',
    }]);
  });

  it('a second edit of the same line replaces its change, never adds a second one', () => {
    const once = applyEdit(draft, 'metal', '18K White Gold (nickel)', FACTS, () => 'c1');
    const twice = applyEdit(once, 'metal', '18K Rose Gold', FACTS, () => 'c2');
    expect(twice.changes.map((c) => c.text)).toEqual(['Metal: 14K Yellow Gold -> 18K Rose Gold']);
  });

  it('setting a line back to the original drops its edit and its change', () => {
    const once = applyEdit(draft, 'metal', '18K White Gold (nickel)', FACTS, () => 'c1');
    const back = applyEdit(once, 'metal', '14K Yellow Gold', FACTS, () => 'c2');
    expect(back.edits.metal).toBeUndefined();
    expect(back.changes).toEqual([]);
  });

  it('removing an edit change from the list puts the line back', () => {
    const once = applyEdit(draft, 'weightAsked', '8', FACTS, () => 'c1');
    const plain = { ...once, changes: [...once.changes, { id: 'c9', text: 'thinner', marks: [], picture: null, source: 'words' as const }] };
    const left = removeChange(plain, 'c1');
    expect(left.edits.weightAsked).toBeUndefined();
    expect(left.changes.map((c) => c.id)).toEqual(['c9']);
    expect(removeChange(plain, 'c9').edits.weightAsked).toBe('8');
  });
});
