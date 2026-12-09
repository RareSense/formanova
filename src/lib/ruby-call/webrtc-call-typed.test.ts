/** Typing into a live call, and a call without silence nudges (used by Improve My CAD). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WebRTCCall, type CallDeps, type StartOptions } from './webrtc-call';

function setup() {
  const sent: Record<string, unknown>[] = [];
  const listeners: Record<string, (e: unknown) => void> = {};
  const dc = {
    readyState: 'open',
    addEventListener: (type: string, fn: (e: unknown) => void) => { listeners[type] = fn; },
    send: (data: string) => sent.push(JSON.parse(data)),
    close: () => {},
  };
  const pc = {
    iceGatheringState: 'complete',
    localDescription: { sdp: 'offer' },
    addEventListener: () => {},
    removeEventListener: () => {},
    addTrack: () => {},
    createDataChannel: () => dc,
    createOffer: async () => ({ type: 'offer', sdp: 'offer' }),
    setLocalDescription: async () => {},
    setRemoteDescription: async () => {},
    close: () => {},
  };
  const track = { enabled: true, stop: () => {} };
  const deps: Partial<CallDeps> = {
    isSupported: () => true,
    getUserMedia: async () => ({ getAudioTracks: () => [track], getTracks: () => [track] }) as unknown as MediaStream,
    createPeerConnection: () => pc as unknown as RTCPeerConnection,
    playAudio: () => {},
  };
  const event = (obj: unknown) => listeners.message({ data: JSON.stringify(obj) });
  return { call: new WebRTCCall({}, deps), sent, event };
}

async function live(options: Partial<StartOptions> = {}) {
  const t = setup();
  await t.call.start({ language: 'en', createSession: async () => ({ sdp: 'answer' }), ...options });
  t.event({ type: 'session.started' });
  return t;
}
const typedEvents = (sent: Record<string, unknown>[]) => sent.filter((e) => e.type === 'response.item.create');
const cues = (sent: Record<string, unknown>[]) => sent.filter((e) => e.type === 'session.instructions.append');

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('typing into a live call', () => {
  it('sends the words to the backend as the user, then asks it to answer', async () => {
    const { call, sent } = await live();
    expect(call.sendUserText('  make it thinner ')).toBe(true);
    expect(sent.slice(-2)).toEqual([
      { type: 'response.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'make it thinner' }] } },
      { type: 'response.create' },
    ]);
  });

  it('waits while the backend still owes tool results', async () => {
    const { call, sent, event } = await live();
    event({ type: 'session.delegation.created', delegation: { id: 'd1' } });
    call.sendUserText('hello');
    expect(typedEvents(sent)).toHaveLength(0);
    event({ type: 'response.event', delegation_id: 'd1', event: { type: 'response.completed' } });
    await vi.advanceTimersByTimeAsync(1100);
    expect(typedEvents(sent)).toHaveLength(1);
  });

  it('does nothing before the call is live or with no words', async () => {
    expect(setup().call.sendUserText('hi')).toBe(false);
    expect((await live()).call.sendUserText('   ')).toBe(false);
  });
});

describe('silence nudges', () => {
  it('are on unless switched off, so sales calls are unchanged', async () => {
    const t = await live();
    await vi.advanceTimersByTimeAsync(9000);
    expect(cues(t.sent).length).toBeGreaterThan(0);
  });

  it('are off for a call where the user is quietly drawing', async () => {
    const t = await live({ silenceCues: false });
    await vi.advanceTimersByTimeAsync(1500);
    t.event({ type: 'session.output_transcript.delta', delta: 'Hi.' });
    const before = cues(t.sent).length;
    await vi.advanceTimersByTimeAsync(40_000);
    expect(cues(t.sent)).toHaveLength(before);
  });
});
