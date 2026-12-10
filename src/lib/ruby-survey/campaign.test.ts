import { describe, expect, it } from 'vitest';
import { blankCampaign, blankInvite, blankQuestion, campaignProblems, forSave, isToken, moveQuestion, newToken, talkLink } from './campaign';

describe('survey campaign helpers', () => {
  it('makes 43-character base64url tokens from 32 random bytes', () => {
    const t = newToken();
    expect(isToken(t)).toBe(true);
    expect(newToken()).not.toBe(t);
    expect(newToken(() => new Uint8Array(32).fill(255))).toBe('_'.repeat(42) + '8');
  });

  it('a new campaign has its own general link and no problems once named', () => {
    const c = blankCampaign();
    expect(isToken(c.link_token)).toBe(true);
    expect(campaignProblems(c)).toEqual(['Add a name', 'Add a goal']);
    expect(campaignProblems({ ...c, name: 'Q4', goal: 'learn' })).toEqual([]);
  });

  it('flags empty questions, a bad length and a broken link', () => {
    const c = { ...blankCampaign(), name: 'Q4', goal: 'learn' };
    expect(campaignProblems({ ...c, questions: [blankQuestion()] })).toEqual(['Fill or remove empty questions']);
    expect(campaignProblems({ ...c, max_minutes: 45 })).toEqual(['Length 1-30 min']);
    expect(campaignProblems({ ...c, invites: [{ ...blankInvite(), token: 'x' }] })).toEqual(['Broken link']);
  });

  it('trims for saving and drops empty extra questions', () => {
    const inv = { ...blankInvite(), name: ' Sam ', extra_questions: [' a ', '  '] };
    const saved = forSave({ ...blankCampaign(), name: ' Q4 ', invites: [inv] });
    expect(saved.name).toBe('Q4');
    expect(saved.invites[0]).toMatchObject({ name: 'Sam', extra_questions: ['a'], token: inv.token });
  });

  it('moves questions within the list only', () => {
    const [a, b] = [blankQuestion(), blankQuestion()];
    expect(moveQuestion([a, b], 1, -1)).toEqual([b, a]);
    expect(moveQuestion([a, b], 0, -1)).toEqual([a, b]);
  });

  it('builds the participant link', () => {
    expect(talkLink('abc', 'https://formanova.ai/')).toBe('https://formanova.ai/talk/abc');
  });
});
