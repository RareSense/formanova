/**
 * Quiet on the Improve call, through the real hook with a fake call engine and
 * fake timers: check-ins at about 25 s and 50 s, the hang-up at about 70 s that
 * ends the call only after her sentence, and nothing that limits a call by time.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CallCallbacks, WebRTCCall } from '@/lib/ruby-call/webrtc-call';
import { buildCallContext } from './call-context';
import { HANG_UP_CUE, STILL_THERE_CUES } from './silence';
import { useFixCall } from './useFixCall';

vi.mock('@/lib/posthog-events', async (original) => {
  const all = await original<Record<string, unknown>>();
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, typeof v === 'function' ? vi.fn() : v]));
});

let cb: CallCallbacks;
const engine = {
  notes: [] as string[],
  endAfterGoodbye: vi.fn(),
  end: vi.fn(),
  start: vi.fn(async () => { cb.onState?.('live'); }),
  appendInstruction(text: string) { engine.notes.push(text); return true; },
  sendUserText: vi.fn(() => true),
  toggleMute: vi.fn(),
};
const turns: { role: 'client' | 'ruby'; text: string; start_ms: null; end_ms: null }[] = [];
const says = (role: 'client' | 'ruby', text: string) => {
  turns.push({ role, text, start_ms: null, end_ms: null });
  cb.onTranscript?.([...turns]);
};

const controls = {
  read: () => ({ view_open: true, captions_on: true, draft_saved: true, tools_visible: [], tools_enabled: false, view_held: false, changes_count: 0, open_sheet: null, awaiting_tap: false, sent: false }),
  openView: () => {}, setCaptions: () => {}, endCall: () => false,
  screenAction: () => ({ ok: true as const }), setLanguage: () => ({ ok: true as const }),
  showView: () => true, showDrawingTools: () => true, holdView: () => 'held' as const, showExtraTool: () => true, showReference: () => true,
  showImageUpload: () => {}, proposeChange: () => {}, proposeEdit: () => ({ ok: false as const, error: 'x' }), openRequest: () => ({}), openSend: () => {}, openChanges: () => {}, rendered: async () => {},
};
const context = () => buildCallContext({
  facts: { words: '', pieceType: '', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  edits: {}, version: {}, versionName: 'V1', photos: [], pictures: [], changes: [], priceCredits: null, creditsAvailable: null,
});

const seconds = (n: number) => act(async () => { await vi.advanceTimersByTimeAsync(n * 1000); });
const open = async () => {
  const hook = renderHook(() => useFixCall({
    language: 'en', controls, getContext: context,
    createCall: (callbacks) => { cb = callbacks; return engine as unknown as WebRTCCall; },
    createSession: vi.fn(async () => ({ sdp: 'x', greeting: '', language: 'en' })) as never,
  }));
  await act(async () => { await hook.result.current.start(); });
  return hook;
};

beforeEach(() => {
  vi.useFakeTimers();
  engine.notes.length = 0;
  turns.length = 0;
  engine.endAfterGoodbye.mockClear();
  engine.end.mockClear();
});
afterEach(() => { vi.useRealTimers(); });

describe('silence on the Improve call', () => {
  it('asks "Are you still there?" at about 25 s and again at about 50 s', async () => {
    await open();
    await seconds(24);
    expect(engine.notes).toEqual([]);
    await seconds(3);
    expect(engine.notes).toEqual([STILL_THERE_CUES[0]]);
    await seconds(24);
    expect(engine.notes).toEqual([STILL_THERE_CUES[0], STILL_THERE_CUES[1]]);
  });

  it('at about 70 s tells her to say she is hanging up, and ends the call only after her sentence has begun', async () => {
    await open();
    await seconds(72);
    expect(engine.notes.at(-1)).toBe(HANG_UP_CUE);
    expect(engine.endAfterGoodbye).not.toHaveBeenCalled();
    expect(engine.end).not.toHaveBeenCalled();
    act(() => says('ruby', "I'm hanging up because it has been quiet. "));
    expect(engine.endAfterGoodbye).toHaveBeenCalledOnce();
  });

  it('ends the call anyway if she never speaks the sentence', async () => {
    await open();
    await seconds(72);
    await seconds(20);
    expect(engine.end).toHaveBeenCalledOnce();
  });

  it('speech resets the timer', async () => {
    await open();
    await seconds(20);
    act(() => says('client', 'the band is too thick'));
    await seconds(20);
    expect(engine.notes).toEqual([]);
  });

  it('typing, drawing and a tap (activity from the screen) reset the timer', async () => {
    const hook = await open();
    await seconds(20);
    act(() => hook.result.current.activity());
    await seconds(20);
    expect(engine.notes).toEqual([]);
    await seconds(7);
    expect(engine.notes).toEqual([STILL_THERE_CUES[0]]);
  });

  it('a typed message resets the timer', async () => {
    const hook = await open();
    await seconds(20);
    act(() => { hook.result.current.say('hello'); });
    await seconds(20);
    expect(engine.notes).toEqual([]);
  });

  it('the user coming back before she speaks the hang-up keeps the call', async () => {
    const hook = await open();
    await seconds(72);
    act(() => hook.result.current.activity());
    act(() => says('ruby', 'Welcome back.'));
    await seconds(40);
    expect(engine.endAfterGoodbye).not.toHaveBeenCalled();
    expect(engine.end).not.toHaveBeenCalled();
  });

  it('never ends a call by its length: a busy hour-long call stays up', async () => {
    const hook = await open();
    for (let i = 0; i < 120; i += 1) {
      await seconds(20);
      act(() => hook.result.current.activity());
    }
    expect(engine.notes).toEqual([]);
    expect(engine.end).not.toHaveBeenCalled();
    expect(engine.endAfterGoodbye).not.toHaveBeenCalled();
  });

  it('stops watching when the call ends', async () => {
    await open();
    act(() => cb.onEnded?.({ turns: [], reason: 'user' } as never));
    await seconds(200);
    expect(engine.notes).toEqual([]);
  });
});
