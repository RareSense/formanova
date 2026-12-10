import { describe, expect, it } from 'vitest';
import type { CallTurn } from '@/lib/ruby-call/webrtc-call';
import { INTRO_MAX_MS, introDone, mergeThreads, mergeTyped, toMessages, type ChatMessage } from './chat';

const t = (role: CallTurn['role'], text: string): CallTurn => ({ role, text, start_ms: null, end_ms: null });
const m = (from: ChatMessage['from'], text: string, at = 0): ChatMessage => ({ id: text, from, text, at });

describe('chat thread', () => {
  it('puts typed words where they were typed', () => {
    const merged = mergeTyped([t('ruby', 'Hi.'), t('client', 'hello'), t('ruby', 'What to change?')], [{ after: 1, text: 'typed' }]);
    expect(merged.map((x) => x.text)).toEqual(['Hi.', 'typed', 'hello', 'What to change?']);
  });

  it('keeps the first time each turn was seen and skips empty turns', () => {
    const times: number[] = [];
    expect(toMessages([t('ruby', 'Hi.'), t('client', ' ')], 'c', times, 10)).toEqual([{ id: 'c0', from: 'ruby', text: 'Hi.', at: 10 }]);
    const later = toMessages([t('ruby', 'Hi there.'), t('client', 'yes')], 'c', times, 99);
    expect(later.map((x) => [x.from, x.text, x.at])).toEqual([['ruby', 'Hi there.', 10], ['user', 'yes', 10]]);
  });

  it('merges a call and a typed chat oldest first', () => {
    const call = [m('ruby', 'a', 1), m('user', 'c', 3)];
    const typed = [m('user', 'b', 2), m('ruby', 'd', 3)];
    expect(mergeThreads(call, typed).map((x) => x.text)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('the opening gives way to the piece and the chat', () => {
  const base = { hasVoice: true, callStatus: 'live' as const, messages: [] as ChatMessage[], pieceReady: true, waitedMs: 1000 };

  it('waits for Ruby to say what the call is for', () => {
    expect(introDone(base)).toBe(false);
    expect(introDone({ ...base, messages: [m('ruby', "Hi, I'm FormaNova's AI assistant.")] })).toBe(false);
    expect(introDone({ ...base, messages: [m('ruby', "Hi, I'm FormaNova's AI assistant. On this call we will look at your ring together.")] })).toBe(true);
  });

  it('moves on when the user already answers', () => {
    expect(introDone({ ...base, messages: [m('ruby', 'Hi'), m('user', 'the band')] })).toBe(true);
  });

  it('shows the piece first: never before it has loaded', () => {
    expect(introDone({ ...base, pieceReady: false, messages: [m('ruby', 'One. Two.')] })).toBe(false);
  });

  it('opens straight away without a call, or when the call failed', () => {
    expect(introDone({ ...base, hasVoice: false })).toBe(true);
    expect(introDone({ ...base, callStatus: 'failed' })).toBe(true);
    expect(introDone({ ...base, callStatus: 'connecting' })).toBe(false);
  });

  it('opens at once when Ruby shows something on the piece side', () => {
    expect(introDone({ ...base, pieceReady: false, callStatus: 'connecting', showing: true })).toBe(true);
  });

  it('never holds the screen past the limit', () => {
    expect(introDone({ ...base, pieceReady: false, callStatus: 'connecting', waitedMs: INTRO_MAX_MS })).toBe(true);
  });
});
