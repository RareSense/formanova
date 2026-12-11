import { describe, expect, it } from 'vitest';
import { ABILITY_FIELDS, abilitiesOf, DEFAULT_ABILITIES, isFreeCall, addQuestion, blankCampaign, blankInvite, blankQuestion, campaignProblems, forSave, groupsOf, isToken, dropQuestion, moveQuestion, moveToGroup, newToken, stepQuestion, talkLink } from './campaign';
import { OWNER_EXAMPLES } from './examples';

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
    expect(campaignProblems(c)).toEqual(['Add a name', 'Add what she does']);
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

  it('moves questions inside their group only', () => {
    const [a, b, c] = [blankQuestion(1), blankQuestion(1), blankQuestion(2)];
    expect(moveQuestion([a, b, c], 1, -1)).toEqual([b, a, c]);
    expect(moveQuestion([a, b], 0, -1)).toEqual([a, b]);
    const list = [a, b, c];
    expect(moveQuestion(list, 1, 1)).toBe(list);
  });

  it('groups the owner examples as written and renumbers groups on save', () => {
    const [cad, photo] = OWNER_EXAMPLES;
    expect(groupsOf(cad.questions).map((g) => g.items.length)).toEqual([3, 1, 2, 4]);
    expect(groupsOf(photo.questions).map((g) => g.items.length)).toEqual([9]);
    expect(cad.questions[7].text).toBe('Did you notice the IMPROVE button? Did you use it? Why, or why not?');
    const gap = [{ ...blankQuestion(2), text: 'a' }, { ...blankQuestion(5), text: 'b' }];
    expect(forSave({ ...blankCampaign(), questions: gap }).questions.map((q) => q.group)).toEqual([1, 2]);
    const added = addQuestion(cad.questions, 2);
    expect(added[4].group).toBe(2);
    expect(added[4].text).toBe('');
  });

  it('builds the participant link', () => {
    expect(talkLink('abc', 'https://formanova.ai/')).toBe('https://formanova.ai/survey/abc');
  });
});

describe('question reorder', () => {
  const qs = OWNER_EXAMPLES[0].questions; // groups 1,1,1,2,3,3,4,4,4,4
  const ids = (l: { id: string }[]) => l.map((q) => q.id).join(' ');
  const groups = (l: { group: number }[]) => l.map((q) => q.group).join('');

  it('a step inside a section swaps; at the edge it joins the next section', () => {
    expect(ids(stepQuestion(qs, 1, -1)).startsWith('q2 q1')).toBe(true);
    const down = stepQuestion(qs, 2, 1);
    expect(ids(down)).toBe(ids(qs));
    expect(groups(down)).toBe('1122334444');
    const up = stepQuestion(qs, 3, -1); // q4 is alone in section 2: it joins section 1, section 2 is gone
    expect(groups(up)).toBe('1111223333');
    expect(stepQuestion(qs, 0, -1)).toBe(qs);
  });

  it('a dropped question takes the target place and section', () => {
    const next = dropQuestion(qs, 0, 8);
    expect(next[8].id).toBe('q1');
    expect(next[8].group).toBe(next[7].group);
    expect(dropQuestion(qs, 2, 2)).toBe(qs);
  });

  it('move to a section puts it last there; past the last makes a new one', () => {
    const toTwo = moveToGroup(qs, 0, 2);
    expect(ids(toTwo).split(' ').slice(0, 4).join(' ')).toBe('q2 q3 q4 q1');
    const fresh = moveToGroup(qs, 0, 5);
    expect(fresh[fresh.length - 1]).toMatchObject({ id: 'q1', group: 5 });
  });

  it('keeps the "How she behaves" notes, trimmed, and sends empty when unset', () => {
    expect(forSave({ ...blankCampaign(), style: '  Casual and warm.  ' }).style).toBe('Casual and warm.');
    expect(forSave(blankCampaign()).style).toBe('');
  });

  it('Ruby Studio: a new call has today\'s abilities and no questions (a free call)', () => {
    const c = blankCampaign();
    expect(c.abilities).toEqual({ show: true, answer_formanova: false, end_call: true, notes: true });
    expect(c.abilities).not.toBe(DEFAULT_ABILITIES);
    expect(isFreeCall(c)).toBe(true);
    expect(isFreeCall({ ...c, questions: [blankQuestion()] })).toBe(false);
  });

  it('an older saved call without abilities saves with the defaults; partial ones keep what is set', () => {
    const { abilities: _drop, ...old } = blankCampaign();
    expect(forSave(old as ReturnType<typeof blankCampaign>).abilities).toEqual(DEFAULT_ABILITIES);
    const partial = { ...blankCampaign(), abilities: { answer_formanova: true } as never };
    expect(forSave(partial).abilities).toEqual({ ...DEFAULT_ABILITIES, answer_formanova: true });
    expect(abilitiesOf({ abilities: { show: 'yes' } as never }).show).toBe(true);
  });

  it('forSave sends what she does and her personality trimmed, with the abilities as set', () => {
    const c = { ...blankCampaign(), goal: '  Help new users make a CAD. ', style: ' Warm, playful ', abilities: { ...DEFAULT_ABILITIES, end_call: false } };
    expect(forSave(c)).toMatchObject({ goal: 'Help new users make a CAD.', style: 'Warm, playful', abilities: { end_call: false, show: true } });
  });

  it('has four short ability labels with one-line hints', () => {
    expect(ABILITY_FIELDS.map((f) => f.label)).toEqual(['Show things on screen', 'Answer FormaNova questions', 'End the call herself', 'Take notes for the team']);
    for (const f of ABILITY_FIELDS) expect(f.hint.length).toBeLessThanOrEqual(40);
  });
});
