import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkClaims } from './claim-guard';
import { createSilenceWatch, HANG_UP_CUE, STILL_THERE_CUES } from './silence';

const make = () => {
  const calls: string[] = [];
  const watch = createSilenceWatch({
    checkIn: (step) => calls.push(`checkin${step}`),
    hangUp: () => calls.push('hangup'),
  });
  return { calls, watch };
};
const seconds = (n: number) => vi.advanceTimersByTime(n * 1000);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('silence on the Improve call', () => {
  it('checks in at about 25 s and 50 s and hangs up at about 70 s', () => {
    const { calls, watch } = make();
    watch.start();
    seconds(24);
    expect(calls).toEqual([]);
    seconds(2);
    expect(calls).toEqual(['checkin1']);
    seconds(23);
    expect(calls).toEqual(['checkin1']);
    seconds(2);
    expect(calls).toEqual(['checkin1', 'checkin2']);
    seconds(18);
    expect(calls).toEqual(['checkin1', 'checkin2']);
    seconds(3);
    expect(calls).toEqual(['checkin1', 'checkin2', 'hangup']);
  });

  it('says each step once and nothing more after the hang-up', () => {
    const { calls, watch } = make();
    watch.start();
    seconds(300);
    expect(calls).toEqual(['checkin1', 'checkin2', 'hangup']);
  });

  it.each(['speech', 'typing', 'drawing', 'tap'])('%s resets the timer: the count starts over', () => {
    const { calls, watch } = make();
    watch.start();
    seconds(20);
    watch.activity();
    seconds(20);
    expect(calls).toEqual([]);
    seconds(6);
    expect(calls).toEqual(['checkin1']);
  });

  it('starts over after a check-in too: the user answered, so 25 s again', () => {
    const { calls, watch } = make();
    watch.start();
    seconds(26);
    watch.activity();
    seconds(24);
    expect(calls).toEqual(['checkin1']);
    seconds(2);
    expect(calls).toEqual(['checkin1', 'checkin1']);
  });

  it('waits while Ruby is still talking, so she never cuts herself off', () => {
    const { calls, watch } = make();
    watch.start();
    seconds(20);
    watch.activity();
    for (let i = 0; i < 20; i += 1) { watch.rubySpoke(); seconds(2); }
    expect(calls).toEqual([]);
    seconds(5);
    expect(calls).toEqual(['checkin1']);
  });

  it('stops for good when asked, and can be started again for a new call', () => {
    const { calls, watch } = make();
    watch.start();
    watch.stop();
    seconds(300);
    expect(calls).toEqual([]);
    watch.start();
    seconds(26);
    expect(calls).toEqual(['checkin1']);
  });

  it('can be cancelled before the hang-up is said (the user came back)', () => {
    const { calls, watch } = make();
    watch.start();
    seconds(69);
    watch.activity();
    seconds(20);
    expect(calls).toEqual(['checkin1', 'checkin2']);
  });
});

describe('what Ruby is told to say', () => {
  it('asks "Are you still there?" first and leaves no time cap', () => {
    expect(STILL_THERE_CUES[0]).toContain('Are you still there?');
    expect(STILL_THERE_CUES[1]).toContain('Are you still there?');
  });

  it('says she is hanging up because it has been quiet and the changes are saved', () => {
    expect(HANG_UP_CUE).toMatch(/hanging up because it has been quiet/);
    expect(HANG_UP_CUE).toMatch(/changes are saved/);
  });

  it('the spoken lines trip no claim rule', () => {
    for (const line of ['Are you still there?', "I'm hanging up because it has been quiet. Your changes are saved."]) {
      expect(checkClaims(line, '', { changes: 0 }), line).toEqual([]);
    }
  });
});
