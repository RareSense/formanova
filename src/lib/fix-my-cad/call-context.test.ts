import { describe, expect, it } from 'vitest';

import { buildCallContext, factsText, type CallContextInput } from './call-context';
import { callLanguage } from './call-language';

const input: CallContextInput = {
  facts: { words: '', pieceType: '', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  edits: {}, version: {}, versionName: 'V1', photos: [], pictures: [], changes: [], priceCredits: null, creditsAvailable: null,
};

describe('call context', () => {
  it('sends every missing value as unknown and no delivered size or dimension', () => {
    const context = buildCallContext(input);
    for (const key of ['piece_type', 'customer_words', 'requested_metal', 'requested_weight', 'calculated_weight', 'note_from_team', 'price_credits'] as const) {
      expect(context[key]).toEqual({ status: 'unknown' });
    }
    expect(context.spec_sheet).toBeNull();
    expect(Object.keys(context).some((k) => /size|dimension/.test(k))).toBe(false);
  });

  it('lists the only piece types Ruby may propose', () => {
    expect(buildCallContext(input).piece_options).toEqual(['Ring', 'Necklace', 'Bracelet', 'Earring', 'Other']);
  });

  it('never says sending is available', () => {
    expect(buildCallContext(input).can_send).toBe(false);
    expect(buildCallContext({ ...input, version: { improvable: false } }).cannot_send_reason).toBe('This version cannot be revised.');
  });

  it('says sending is available only when the screen can send, with a tap', () => {
    const open = buildCallContext({ ...input, send: { available: true, sent: false } });
    expect(open.can_send).toBe(true);
    expect(open.cannot_send_reason).toBe('');
    const closed = buildCallContext({ ...input, version: { improvable: false }, send: { available: false, sent: false } });
    expect(closed.can_send).toBe(false);
    expect(closed.cannot_send_reason).toBe('This version cannot be revised.');
  });

  it('after a real send says it was sent, and that nothing more can be sent', () => {
    const done = buildCallContext({ ...input, send: { available: true, sent: true } });
    expect(done.can_send).toBe(false);
    expect(done.cannot_send_reason).toMatch(/already sent/i);
  });

  it('labels pictures, keeps comments and never sends the picture itself', () => {
    const context = buildCallContext({
      ...input, photos: ['https://x/secret.jpg'], pictures: [{ id: 'p', src: 'data:image/jpeg;base64,AAAA', note: 'like this' }],
    });
    expect(context.images).toEqual([{ label: 'your photo 1', comment: '' }, { label: 'added photo 1', comment: 'like this' }]);
    expect(JSON.stringify(context)).not.toMatch(/base64|secret/);
  });

  it('gives the claim guard the price Ruby may say', () => {
    expect(factsText(buildCallContext(input))).toContain('140 credits');
    expect(factsText(buildCallContext({ ...input, priceCredits: 150 }))).toContain('150 credits');
  });

  it('lists the site metals as the only ones Ruby may offer, and lets the guard hear them', () => {
    const context = buildCallContext(input);
    expect(context.metal_options).toContain('18K White Gold (nickel)');
    expect(context.metal_options).not.toContain('Copper');
    expect(factsText(context)).toContain('18K White Gold (nickel)');
  });

  it('picks a call language from the browser', () => {
    expect(callLanguage('fr-FR')).toBe('fr');
    expect(callLanguage('zh-TW')).toBe('zh-tw');
    expect(callLanguage('xx')).toBe('en');
    expect(callLanguage(undefined)).toBe('en');
  });
});
