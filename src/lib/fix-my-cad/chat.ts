/**
 * The Improve call as a chat (owner 2026-12-10, "like WhatsApp"): Ruby's words
 * and the user's, spoken or typed, as one thread in the order they happened.
 * Also when the opening (Ruby's orb alone, the piece loading behind) gives way
 * to the piece and the chat side by side.
 */
import type { CallTurn } from '@/lib/ruby-call/webrtc-call';
import { splitSentences } from './claim-guard';

export interface ChatMessage {
  id: string;
  from: 'ruby' | 'user';
  text: string;
  /** When it first appeared, to put calls and typed chats in one order. */
  at: number;
}

/** The call's turns with what was typed during it put where it was typed. */
export function mergeTyped(turns: CallTurn[], typedAt: { after: number; text: string }[]): CallTurn[] {
  const merged = [...turns];
  [...typedAt].reverse().forEach(({ after, text }) => {
    merged.splice(after, 0, { role: 'client', text, start_ms: null, end_ms: null });
  });
  return merged;
}

/**
 * Turns as chat messages. `times` keeps, per position, when that turn was first
 * seen; new positions get `now`. Empty turns (a breath, a cough) are left out.
 */
export function toMessages(turns: CallTurn[], prefix: string, times: number[], now: number): ChatMessage[] {
  const out: ChatMessage[] = [];
  turns.forEach((turn, i) => {
    if (times[i] === undefined) times[i] = now;
    const text = turn.text.trim();
    if (!text) return;
    out.push({ id: `${prefix}${i}`, from: turn.role === 'ruby' ? 'ruby' : 'user', text, at: times[i] });
  });
  return out;
}

/** Several threads as one, oldest first; equal times keep their own order. */
export function mergeThreads(...threads: ChatMessage[][]): ChatMessage[] {
  return threads
    .flatMap((thread, t) => thread.map((m, i) => ({ m, t, i })))
    .sort((a, b) => a.m.at - b.m.at || a.t - b.t || a.i - b.i)
    .map(({ m }) => m);
}

/** The opening never holds the screen longer than this, whatever happens. */
export const INTRO_MAX_MS = 12_000;

export interface IntroState {
  /** There is a Ruby call on this screen (not only the typed guide). */
  hasVoice: boolean;
  callStatus: 'idle' | 'connecting' | 'live' | 'ended' | 'failed';
  messages: ChatMessage[];
  pieceReady: boolean;
  /** Since the screen opened. */
  waitedMs: number;
  /** Ruby (or the user) already opened something on the piece's side: a sheet, a picture, the tools. */
  showing?: boolean;
}

/**
 * True once the piece and the chat should show. Like a person opening a call:
 * Ruby says what the call is for first (two finished sentences, or the user
 * already answering), and the piece has loaded. Without a call, as soon as the
 * piece is in. At once when something is opened on the piece's side. Never
 * later than INTRO_MAX_MS.
 */
export function introDone(s: IntroState): boolean {
  if (s.waitedMs >= INTRO_MAX_MS || s.showing) return true;
  if (!s.pieceReady) return false;
  if (!s.hasVoice || s.callStatus === 'ended' || s.callStatus === 'failed') return true;
  if (s.callStatus !== 'live') return false;
  if (s.messages.some((m) => m.from === 'user')) return true;
  const first = s.messages.find((m) => m.from === 'ruby');
  if (!first) return false;
  const done = splitSentences(first.text).filter((x) => /[.!?]\s*$/.test(x.trim())).length;
  return done >= 2 || s.messages.filter((m) => m.from === 'ruby').length > 1;
}
