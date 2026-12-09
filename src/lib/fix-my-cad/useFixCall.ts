/**
 * The live Ruby call on the Fix My CAD screen. Same call engine as sales
 * (WebRTCCall + DelegationRunner), nothing else shared: its own session, tools,
 * claim guard and fix_cad_ events. The call is not recorded or saved yet.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  trackFixCadCallConnected, trackFixCadCallEnded, trackFixCadCallFailed, trackFixCadCallStarted, trackFixCadClaimFlagged,
} from '@/lib/posthog-events';
import { claimsOnScreen, falseScreenClaim, SCREEN_CLAIM_GRACE_MS, SCREEN_CLAIM_NOTE } from '@/lib/ruby-call/screen-claims';
import { WebRTCCall, type CallCallbacks, type CallErrorCode, type CallTurn } from '@/lib/ruby-call/webrtc-call';
import { factsText, type FixCallContext } from './call-context';
import { checkClaims, claimNote, splitSentences, type ClaimRuleId } from './claim-guard';
import { startFixSession } from './fix-call-api';
import { createFixTools, type FixScreenControls } from './fix-tools';

export type FixCallStatus = 'idle' | 'connecting' | 'live' | 'ended' | 'failed';

export interface FixCallOptions {
  language: string;
  controls: FixScreenControls;
  getContext: () => FixCallContext;
  /** Test seams. */
  createCall?: (callbacks: CallCallbacks) => WebRTCCall;
  createSession?: typeof startFixSession;
}

/** The line shown on screen when Ruby says a number she was not given. */
function truthLine(sentence: string, context: FixCallContext): string {
  if (/weigh|gram/i.test(sentence)) {
    const weight = context.calculated_weight.value;
    return weight ? `Estimated weight: ${weight}` : 'Weight: not available for this piece';
  }
  if (/credit|cost|price|dollar/i.test(sentence)) return `Price: ${context.price_credits.value ?? '140'} credits`;
  if (/size|\bmm\b|millimet|wide|thick|dimension/i.test(sentence)) return 'Size: not available for this piece';
  return 'That number is not in the details of this piece.';
}

/** How loud Ruby is (0..1), so the engine knows she is already speaking. */
function meter(stream: MediaStream): { level: () => number; close: () => void } {
  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    return {
      level: () => {
        analyser.getByteTimeDomainData(data);
        return Math.sqrt(data.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) / data.length);
      },
      close: () => { void context.close(); },
    };
  } catch {
    return { level: () => 0, close: () => {} };
  }
}

export function useFixCall(options: FixCallOptions) {
  const [status, setStatus] = useState<FixCallStatus>('idle');
  const [error, setError] = useState<CallErrorCode | null>(null);
  const [caption, setCaption] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const latest = useRef(options);
  latest.current = options;
  const call = useRef<WebRTCCall | null>(null);

  const book = useRef({
    turns: [] as CallTurn[], typed: [] as string[], checked: new Map<number, number>(), flagged: new Set<string>(),
    toolCalls: 0, claimFlags: 0, startedAt: 0, lastClientAt: 0, lastShownAt: 0, busy: false,
  });

  /** What Ruby may repeat: the facts, and what the user said or typed. */
  const knownText = useCallback((turns: CallTurn[]) => [
    factsText(latest.current.getContext()),
    ...turns.filter((t) => t.role === 'client').map((t) => t.text),
    ...book.current.typed,
  ].join(' '), []);

  /** Checks every finished sentence of Ruby's once. */
  const guard = useCallback((turns: CallTurn[]) => {
    const state = book.current;
    turns.forEach((turn, index) => {
      if (turn.role !== 'ruby') return;
      const sentences = splitSentences(turn.text);
      const finished = index < turns.length - 1 || /[.!?]\s*$/.test(turn.text) ? sentences.length : sentences.length - 1;
      for (let i = state.checked.get(index) ?? 0; i < finished; i += 1) {
        const context = latest.current.getContext();
        const screen = latest.current.controls.read();
        const hits: ClaimRuleId[] = checkClaims(sentences[i], knownText(turns), {
          changes: screen.changes_count, awaitingTap: screen.awaiting_tap,
        });
        for (const rule of hits) {
          const key = `${index}:${rule}`;
          if (state.flagged.has(key)) continue;
          state.flagged.add(key);
          state.claimFlags += 1;
          trackFixCadClaimFlagged({ rule });
          call.current?.appendInstruction(claimNote(rule));
          if (rule === 'number') setWarning(truthLine(sentences[i], context));
        }
        if (claimsOnScreen(sentences[i])) {
          setTimeout(() => {
            if (falseScreenClaim(state)) call.current?.appendInstruction(SCREEN_CLAIM_NOTE);
          }, SCREEN_CLAIM_GRACE_MS);
        }
      }
      state.checked.set(index, Math.max(state.checked.get(index) ?? 0, finished));
    });
  }, [knownText]);

  const start = useCallback(async () => {
    if (call.current) return;
    const state = book.current;
    Object.assign(state, {
      turns: [], typed: [], checked: new Map(), flagged: new Set(), toolCalls: 0, claimFlags: 0, startedAt: Date.now(),
      lastClientAt: 0, lastShownAt: 0, busy: false,
    });
    setStatus('connecting');
    setError(null);
    setCaption('');
    setWarning(null);
    setMuted(false);
    let ruby = { level: () => 0, close: () => {} };
    let connected = false;
    let failed = false;
    const callbacks: CallCallbacks = {
      onState: (next) => {
        if (next === 'live' && !connected) {
          connected = true;
          setStatus('live');
          trackFixCadCallConnected();
        }
      },
      onTranscript: (turns) => {
        const last = turns[turns.length - 1];
        if (last?.role === 'client') state.lastClientAt = Date.now();
        else if (last) setCaption(splitSentences(last.text).slice(-2).join(' '));
        state.turns = turns;
        guard(turns);
      },
      onMuteChange: setMuted,
      onBusy: (busy) => { state.busy = busy; },
      onRemoteStream: (stream) => { ruby = meter(stream); },
      onError: (code) => {
        failed = true;
        setError(code);
        trackFixCadCallFailed({ code });
      },
      onEnded: () => {
        ruby.close();
        call.current = null;
        setStatus(failed ? 'failed' : 'ended');
        if (connected) {
          trackFixCadCallEnded({
            seconds: Math.round((Date.now() - state.startedAt) / 1000),
            tool_calls: state.toolCalls, claim_flags: state.claimFlags, typed: state.typed.length,
          });
        }
      },
    };
    const next = latest.current.createCall ? latest.current.createCall(callbacks) : new WebRTCCall(callbacks);
    call.current = next;
    trackFixCadCallStarted();
    // Built per call, so the tools always drive the current screen.
    const run = createFixTools(new Proxy({} as FixScreenControls, {
      get: (_, key: keyof FixScreenControls) => latest.current.controls[key],
    }));
    await next.start({
      language: latest.current.language,
      silenceCues: false,
      rubyLevel: () => ruby.level(),
      createSession: ({ sdp, language }) =>
        (latest.current.createSession ?? startFixSession)({ sdp, language, context: latest.current.getContext() }),
      runTool: async (name, args) => {
        state.toolCalls += 1;
        // The card's words are the model's: a number nobody gave must not reach the saved change.
        if (name === 'propose_change' && checkClaims(String(args.text ?? ''), knownText(state.turns)).includes('number')) {
          state.claimFlags += 1;
          trackFixCadClaimFlagged({ rule: 'number' });
          return { ok: false, error: 'That has a number the customer did not give. Use only their words.' };
        }
        const output = await run(name, args);
        if (output.ok) state.lastShownAt = Date.now();
        return output;
      },
    });
  }, [guard, knownText]);

  const end = useCallback(() => { void call.current?.end(); }, []);
  useEffect(() => end, [end]);

  /** A typed message. False when there is no live call to take it. */
  const say = useCallback((text: string): boolean => {
    const sent = call.current?.sendUserText(text) ?? false;
    if (sent) book.current.typed.push(text.trim());
    return sent;
  }, []);

  /** What the user did on screen, for Ruby ("[Screen] ..."). */
  const note = useCallback((text: string) => {
    book.current.lastShownAt = Date.now();
    call.current?.appendInstruction(`[Screen] ${text}`);
  }, []);

  const toggleMute = useCallback(() => call.current?.toggleMute(), []);

  return { status, error, caption, warning, muted, start, end, say, note, toggleMute, clearWarning: () => setWarning(null) };
}
