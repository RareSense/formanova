import { describe, expect, it } from 'vitest';
import { buildRequestFacts } from './facts';

describe('fix-my-cad request facts', () => {
  it('leaves every missing value empty rather than guessing', () => {
    expect(buildRequestFacts({ jewelryType: null, prompt: null, version: { asset_id: 'a', position: 0 } })).toEqual({
      words: '', pieceType: '', dimensions: '', metal: '', weightAsked: '', weightMade: '',
    });
  });

  it('reads the words, type, asked metal and weight from the version', () => {
    const facts = buildRequestFacts({
      jewelryType: 'ring',
      prompt: 'a pear ring',
      version: {
        asset_id: 'a', position: 0,
        weight_target: { grams: 6, tolerance_pct: 10, alloy_id: 'au14y' },
        metal_volume_mm3: 400,
      },
    });
    expect(facts.words).toBe('a pear ring');
    expect(facts.pieceType).toBe('Ring');
    expect(facts.metal).toMatch(/14K/i);
    expect(facts.weightAsked).toBe('6 g (+/- 10%)');
    expect(facts.weightMade).toMatch(/g/);
    expect(facts.dimensions).toBe('');
  });

  it('prefills dimensions from sizes already in their words', () => {
    const facts = buildRequestFacts({ jewelryType: 'ring', prompt: 'pear ring, US 7, band 2mm wide', version: { asset_id: 'a', position: 0 } });
    expect(facts.dimensions).toBe('US 7, 2mm wide');
  });

  it('gives no delivered weight when the metal is not known', () => {
    const facts = buildRequestFacts({ jewelryType: 'ring', prompt: null, version: { asset_id: 'a', position: 0, metal_volume_mm3: 400 } });
    expect(facts.weightMade).toBe('');
  });

  it('falls back to the run request for metal and weight when the version has none (real runs send material + weight_target)', () => {
    const facts = buildRequestFacts({
      jewelryType: 'ring', prompt: 'x', version: { asset_id: 'a', position: 0 } as never,
      run: { material: { alloy: '18K White Gold (nickel)', density_g_cm3: 15.6 }, weightTarget: { grams: 6, tolerance_pct: 10 } },
    });
    expect(facts.metal).toBe('18K White Gold (nickel)');
    expect(facts.weightAsked).toBe('6 g (+/- 10%)');
  });

  it('keeps the version values first when both are there', () => {
    const facts = buildRequestFacts({
      jewelryType: 'ring', prompt: 'x',
      version: { asset_id: 'a', position: 0, weight_target: { grams: 4, alloy_id: 'au9y' } } as never,
      run: { material: { alloy: '18K White Gold' }, weightTarget: { grams: 6 } },
    });
    expect(facts.metal).toBe('9K Yellow Gold');
    expect(facts.weightAsked).toBe('4 g (+/- 5%)');
  });
});
