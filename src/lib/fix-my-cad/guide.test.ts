import { describe, expect, it } from 'vitest';
import { guideLine, guideReduce, initialGuide, type GuideState } from './guide';

const run = (...events: Parameters<typeof guideReduce>[1][]) =>
  events.reduce((acc, event) => {
    const next = guideReduce(acc.state, event);
    return { state: next.state, effects: [...acc.effects, ...next.effects] };
  }, { state: initialGuide as GuideState, effects: [] as ReturnType<typeof guideReduce>['effects'] });

describe('fix-my-cad typed guide', () => {
  it('opens by offering to be shown, with a yes and a no', () => {
    const line = guideLine(initialGuide, 'ring');
    expect(line.say).toContain('ring');
    expect(line.choices.map((c) => c.id)).toEqual(['show', 'tell']);
  });

  it('never calls the piece a ring when the type is unknown', () => {
    expect(guideLine(initialGuide, null).say).toContain('your design');
  });

  it('adds a marked change only after a yes', () => {
    const asked = run({ type: 'choose', id: 'show' }, { type: 'marked' }, { type: 'typed', text: 'too thin' });
    expect(guideLine(asked.state, 'ring').say).toContain('too thin');
    expect(asked.effects.map((e) => e.type)).toEqual(['freezeView']);
    const yes = guideReduce(asked.state, { type: 'choose', id: 'yes' });
    expect(yes.effects).toEqual([{ type: 'addChange', text: 'too thin' }, { type: 'showLive' }]);
  });

  it('adds nothing on a no and lets them word it again on the same marks', () => {
    const no = run({ type: 'choose', id: 'show' }, { type: 'marked' }, { type: 'typed', text: 'x' }, { type: 'choose', id: 'no' });
    expect(no.effects.some((e) => e.type === 'addChange')).toBe(false);
    expect(no.state.drawing).toBe(true);
  });

  it('confirms typed words without a mark too, and can show where first', () => {
    const asked = run({ type: 'choose', id: 'tell' }, { type: 'typed', text: 'make it wider' });
    expect(guideLine(asked.state, 'ring').choices.map((c) => c.id)).toEqual(['yes', 'no', 'show']);
    const shown = guideReduce(asked.state, { type: 'choose', id: 'show' });
    expect(shown.state.pending).toBe('make it wider');
    const marked = guideReduce(shown.state, { type: 'marked' });
    expect(marked.state.step).toBe('confirm');
  });

  it('opens My changes when they are done, where the send step is', () => {
    const done = run({ type: 'typed', text: 'wider' }, { type: 'choose', id: 'yes' }, { type: 'choose', id: 'done' });
    expect(done.effects.map((e) => e.type)).toEqual(['addChange', 'showLive', 'openChanges']);
    expect(guideLine(done.state, 'ring').say).not.toMatch(/at the top/i);
  });

  it('opens My request from the tell step to add a picture', () => {
    const asked = run({ type: 'choose', id: 'tell' }, { type: 'choose', id: 'picture' });
    expect(asked.effects).toEqual([{ type: 'openPictures' }]);
  });

  it('offers My changes on the first line only when there are saved changes', () => {
    expect(guideLine(initialGuide, 'ring').choices.map((c) => c.id)).toEqual(['show', 'tell']);
    const back = guideLine(initialGuide, 'ring', 2);
    expect(back.choices.map((c) => c.id)).toEqual(['show', 'tell', 'done']);
    expect(back.choices[2].label).toBe('My changes');
  });
});
