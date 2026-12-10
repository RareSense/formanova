/**
 * Typing to Ruby when there is no call. Same facts, show-only tools and claim
 * check as the call; a reply is checked before it is shown. Only a tap adds.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  trackFixCadClaimFlagged, trackFixCadTextEnded, trackFixCadTextFailed, trackFixCadTextStarted,
} from '@/lib/posthog-events';
import type { CallEndReason, CallTurn } from '@/lib/ruby-call/webrtc-call';
import { factsText, type FixCallContext } from './call-context';
import type { FixSession } from './call-record';
import { toMessages, type ChatMessage } from './chat';
import { checkClaims, splitSentences, type ClaimRuleId } from './claim-guard';
import { runFixTextTurn, type FixTextAnswer, type FixTextRequest } from './fix-text-api';
import { createFixTools, type FixScreenControls } from './fix-tools';
import { guardTools, REFUSAL, truthLine } from './guard';
import { newId } from './id';

/** A tool loop never runs away. */
const MAX_ROUNDS = 5;
const MAX_NOTES = 10;

export interface FixTextOptions {
  language: string;
  controls: FixScreenControls;
  getContext: () => FixCallContext;
  changeIds: () => string[];
  send?: (request: FixTextRequest) => Promise<FixTextAnswer>;
  onRecord: (session: FixSession) => void;
  /** Ruby could not answer: the words go to the scripted guide instead. */
  onUnavailable: (text: string) => void;
}

const fresh = () => ({
  sessionId: '', previous: null as string | null, turns: [] as CallTurn[], notes: [] as string[], queue: [] as string[],
  startIds: new Set<string>(), startedAt: 0, toolCalls: 0, claimFlags: 0, busy: false,
});

const turn = (role: CallTurn['role'], text: string): CallTurn => ({ role, text, start_ms: null, end_ms: null });

export function useFixText(options: FixTextOptions) {
  const [status, setStatus] = useState<'ready' | 'thinking' | 'failed'>('ready');
  const [caption, setCaption] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  /** Every typed chat on this screen, for the chat thread. */
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const thread = useRef({ earlier: [] as ChatMessage[], shown: [] as ChatMessage[], times: [] as number[], chats: 0 });
  const showThread = useCallback(() => {
    const t = thread.current;
    t.shown = [...t.earlier, ...toMessages(book.current.turns, `text${t.chats}-`, t.times, Date.now())];
    setMessages(t.shown);
  }, []);
  const latest = useRef(options);
  latest.current = options;
  const book = useRef(fresh());

  const snapshot = useCallback((reason: FixSession['reason']): FixSession | null => {
    const s = book.current;
    if (!s.turns.some((t) => t.role === 'client')) return null;
    return { sessionId: s.sessionId, mode: 'text', turns: [...s.turns], startedAt: s.startedAt, reason, startIds: s.startIds };
  }, []);

  /** Saves the conversation and starts clean. */
  const finish = useCallback((reason: CallEndReason = 'user') => {
    const done = snapshot(reason);
    if (done) {
      latest.current.onRecord(done);
      trackFixCadTextEnded({
        messages: done.turns.filter((t) => t.role === 'client').length,
        tool_calls: book.current.toolCalls, claim_flags: book.current.claimFlags,
      });
    }
    book.current = fresh();
    Object.assign(thread.current, { earlier: thread.current.shown, times: [], chats: thread.current.chats + 1 });
    setStatus('ready');
    setCaption('');
    setWarning(null);
  }, [snapshot]);

  const run = useCallback(async () => {
    const s = book.current;
    if (s.busy) return;
    s.busy = true;
    const said = () => s.turns.filter((t) => t.role === 'client').map((t) => t.text);
    const known = () => [factsText(latest.current.getContext()), ...said()].join(' ');
    const flag = (rule: ClaimRuleId, sentence: string) => {
      s.claimFlags += 1;
      trackFixCadClaimFlagged({ rule });
      if (rule === 'number') setWarning(truthLine(sentence, latest.current.getContext()));
    };
    const tools = guardTools(createFixTools(new Proxy({} as FixScreenControls, {
      get: (_, key: keyof FixScreenControls) => latest.current.controls[key],
    })), known, () => flag('number', ''));

    /** The reply as it may be shown: a false sentence is never put on screen. */
    const checked = (reply: string, question: string): string => {
      const screen = latest.current.controls.read();
      const hits = splitSentences(reply).flatMap((sentence) => checkClaims(sentence, known(), {
        changes: screen.changes_count, awaitingTap: screen.awaiting_tap, sent: screen.sent,
      }).map((rule) => ({ rule, sentence })));
      for (const hit of hits) flag(hit.rule, `${hit.sentence} ${question}`);
      return hits.length ? REFUSAL : reply;
    };

    let text = '';
    try {
      while (s.queue.length && book.current === s) {
        text = s.queue.shift()!;
        const earlier = said();
        s.turns.push(turn('client', text));
        showThread();
        setStatus('thinking');
        setWarning(null);
        const request = (extra: Partial<FixTextRequest>): FixTextRequest => ({
          language: latest.current.language,
          call_session_id: s.sessionId,
          fix_context: latest.current.getContext(),
          previous_id: s.previous,
          text: null,
          screen_notes: [],
          said: earlier,
          awaiting_tap: latest.current.controls.read().awaiting_tap,
          tool_outputs: null,
          ...extra,
        });
        const send = latest.current.send ?? runFixTextTurn;
        let answer = await send(request({ text, screen_notes: s.notes.splice(0) }));
        const replies: string[] = [];
        for (let round = 1; book.current === s; round += 1) {
          s.previous = answer.response_id;
          for (const rule of answer.flags) flag(rule as ClaimRuleId, text);
          if (answer.reply) replies.push(checked(answer.reply, text));
          if (!answer.tool_calls.length) break;
          if (round >= MAX_ROUNDS) {
            // An unanswered tool call cannot be continued from.
            s.previous = null;
            break;
          }
          const outputs = [];
          for (const call of answer.tool_calls) {
            s.toolCalls += 1;
            let args: Record<string, unknown> = {};
            try { args = JSON.parse(call.arguments || '{}'); } catch { /* the tool refuses empty input */ }
            outputs.push({ call_id: call.call_id, output: JSON.stringify(await tools(call.name, args)) });
          }
          answer = await send(request({ tool_outputs: outputs }));
        }
        if (book.current !== s) break;
        const reply = replies.join(' ').trim();
        if (reply) s.turns.push(turn('ruby', reply));
        showThread();
        setCaption(reply);
        setStatus('ready');
      }
    } catch {
      if (book.current === s) {
        trackFixCadTextFailed();
        const waiting = [text, ...s.queue.splice(0)].filter(Boolean).join(' ');
        s.previous = null;
        setStatus('failed');
        latest.current.onUnavailable(waiting);
      }
    } finally {
      s.busy = false;
    }
  }, [showThread]);

  const say = useCallback((words: string) => {
    const s = book.current;
    const text = words.trim();
    if (!text) return;
    if (!s.sessionId) {
      Object.assign(s, { sessionId: newId(), startedAt: Date.now(), startIds: new Set(latest.current.changeIds()) });
      trackFixCadTextStarted();
    }
    s.queue.push(text);
    void run();
  }, [run]);

  /** What the user did on screen; Ruby gets it with the next message. */
  const note = useCallback((text: string) => {
    book.current.notes = [...book.current.notes, text].slice(-MAX_NOTES);
  }, []);

  // Closing the screen keeps the conversation.
  useEffect(() => () => finish(), [finish]);

  return { status, caption, warning, messages, say, note, finish, snapshot, clearWarning: () => setWarning(null) };
}
