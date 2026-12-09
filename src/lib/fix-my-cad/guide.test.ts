import { describe, expect, it } from 'vitest';
import { guideLine, guideReduce, initialGuide, type GuideState } from './guide';

const run = (...events: Parameters<typeof guideReduce>[1][]) =>
  events.reduce((acc, event) => {
    const next = guideReduce(acc.state, event);
    return { state: next.state, effects: [...acc.effects, ...next.effects] };
  }, { state: initialGuide as GuideState, effects: [] as ReturnType<typeof guideReduce>['effects'] });

describe('fix-my-cad typed guide', () => {
  it('opens without any step before drawing: turn, stop and draw, or type', () => {
    const line = guideLine(initialGuide, 'ring');
    expect(line.say).toContain('ring');
    expect(line.say).toMatch(/stop/i);
    expect(line.choices.map((c) => c.id)).toEqual(['picture']);
    expect(JSON.stringify(line)).not.toMatch(/show you|let me show|freeze|picture of the view/i);
  });

  it('has no choice or effect that freezes the view: the screen holds it by itself', () => {
    const lines = (['intro', 'draw', 'explain', 'confirm', 'reword', 'added', 'done'] as const)
      .flatMap((step) => [false, true].map((drawing) => guideLine({ ...initialGuide, step, drawing, pending: 'x' }, 'ring')));
    for (const line of lines) expect(line.choices.map((c) => c.id)).not.toContain('show');
  });

  it('never calls the piece a ring when the type is unknown', () => {
    expect(guideLine(initialGuide, null).say).toContain('your design');
  });

  it('adds a marked change only after a yes', () => {
    const asked = run({ type: 'marked' }, { type: 'typed', text: 'too thin' });
    expect(guideLine(asked.state, 'ring').say).toContain('too thin');
    expect(asked.state.drawing).toBe(true);
    expect(asked.effects).toEqual([]);
    const yes = guideReduce(asked.state, { type: 'choose', id: 'yes' });
    expect(yes.effects).toEqual([{ type: 'addChange', text: 'too thin' }, { type: 'showLive' }]);
  });

  it('adds nothing on a no and lets them word it again on the same marks', () => {
    const no = run({ type: 'marked' }, { type: 'typed', text: 'x' }, { type: 'choose', id: 'no' });
    expect(no.effects.some((e) => e.type === 'addChange')).toBe(false);
    expect(no.state.drawing).toBe(true);
  });

  it('confirms typed words without a mark too, and a mark drawn then keeps the words', () => {
    const asked = run({ type: 'typed', text: 'make it wider' });
    expect(guideLine(asked.state, 'ring').choices.map((c) => c.id)).toEqual(['yes', 'no']);
    const marked = guideReduce(asked.state, { type: 'marked' });
    expect(marked.state.pending).toBe('make it wider');
    expect(marked.state.step).toBe('confirm');
  });

  it('opens My changes when they are done, where the send step is', () => {
    const done = run({ type: 'typed', text: 'wider' }, { type: 'choose', id: 'yes' }, { type: 'choose', id: 'done' });
    expect(done.effects.map((e) => e.type)).toEqual(['addChange', 'showLive', 'openChanges']);
    expect(guideLine(done.state, 'ring').say).not.toMatch(/at the top/i);
  });

  it('opens My request from the first line to add a picture', () => {
    const asked = run({ type: 'choose', id: 'picture' });
    expect(asked.effects).toEqual([{ type: 'openPictures' }]);
  });

  it('offers My changes on the first line only when there are saved changes', () => {
    expect(guideLine(initialGuide, 'ring').choices.map((c) => c.id)).toEqual(['picture']);
    const back = guideLine(initialGuide, 'ring', 2);
    expect(back.choices.map((c) => c.id)).toEqual(['picture', 'done']);
    expect(back.choices[1].label).toBe('My changes');
  });
});
