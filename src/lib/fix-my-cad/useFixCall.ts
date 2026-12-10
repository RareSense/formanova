/**
 * The live Ruby call on the Improve My CAD screen. Same call engine as sales
 * (WebRTCCall + DelegationRunner), nothing else shared: its own session, tools,
 * claim guard and fix_cad_ events. The words are saved, and the audio is recorded
 * and uploaded with the sales CallRecorder, exactly like a sales call.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  trackFixCadCallConnected, trackFixCadCallEnded, trackFixCadCallFailed, trackFixCadCallStarted, trackFixCadClaimFlagged,
} from '@/lib/posthog-events';
import { CallRecorder } from '@/lib/ruby-call/call-recorder';
import { callAudioUploader } from '@/lib/ruby-call/sales-call-api';
import { claimsOnScreen, falseScreenClaim, SCREEN_CLAIM_GRACE_MS, SCREEN_CLAIM_NOTE } from '@/lib/ruby-call/screen-claims';
import { WebRTCCall, type CallCallbacks, type CallErrorCode, type CallTurn } from '@/lib/ruby-call/webrtc-call';
import { factsText, type FixCallContext } from './call-context';
import { mergeTyped, toMessages, type ChatMessage } from './chat';
import { checkClaims, claimNote, splitSentences, type ClaimRuleId } from './claim-guard';
import type { FixSession } from './call-record';
import { startFixSession } from './fix-call-api';
import { createFixTools, type FixScreenControls } from './fix-tools';
import { guardTools, truthLine } from './guard';
import { newId } from './id';
import { createSilenceWatch, HANG_UP_CUE, STILL_THERE_CUES, type SilenceWatch } from './silence';

/** If she never speaks the hang-up sentence, the call still ends. */
const HANG_UP_FALLBACK_MS = 15_000;

export type FixCallStatus = 'idle' | 'connecting' | 'live' | 'ended' | 'failed';

export interface FixCallOptions {
  language: string;
  controls: FixScreenControls;
  getContext: () => FixCallContext;
  changeIds?: () => string[];
  /** A connected call that ended, to be saved. */
  onRecord?: (session: FixSession) => void;
  /** Test seams. */
  createCall?: (callbacks: CallCallbacks) => WebRTCCall;
  createSession?: typeof startFixSession;
  createRecorder?: () => CallRecorder;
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
  /** The whole conversation so far, every call on this screen, for the chat. */
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const thread = useRef({ earlier: [] as ChatMessage[], shown: [] as ChatMessage[], times: [] as number[], calls: 0 });
  const latest = useRef(options);
  latest.current = options;
  const call = useRef<WebRTCCall | null>(null);
  const recorder = useRef<CallRecorder | null>(null);
  // The tab closes mid-call: the newest audio goes with keepalive, like sales.
  useEffect(() => {
    const hide = () => { if (call.current) recorder.current?.pageHide(); };
    const show = () => recorder.current?.pageShow();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, []);
  /** Ruby's live loudness for the orb; zero when there is no call. */
  const loudness = useRef<() => number>(() => 0);
  const quiet = useRef<{ watch: SilenceWatch | null; hanging: { rubyChars: number; fallback: ReturnType<typeof setTimeout> } | null }>({
    watch: null, hanging: null,
  });

  /** Set per call: what any user action calls to reset the quiet count. */
  const activeUser = useRef<() => void>(() => {});
  const stopQuiet = useCallback(() => {
    const q = quiet.current;
    if (q.hanging) clearTimeout(q.hanging.fallback);
    q.hanging = null;
    q.watch?.stop();
  }, []);

  const book = useRef({
    sessionId: '', startIds: new Set<string>(), typedAt: [] as { after: number; text: string }[],
    turns: [] as CallTurn[], typed: [] as string[], checked: new Map<number, number>(), flagged: new Set<string>(),
    toolCalls: 0, claimFlags: 0, startedAt: 0, lastClientAt: 0, lastShownAt: 0, busy: false,
  });

  /** Puts this call's turns, typed words included, after the earlier calls' in the chat. */
  const showThread = useCallback(() => {
    const state = book.current;
    const t = thread.current;
    t.shown = [...t.earlier, ...toMessages(mergeTyped(state.turns, state.typedAt), `call${t.calls}-`, t.times, Date.now())];
    setMessages(t.shown);
  }, []);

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
          changes: screen.changes_count, awaitingTap: screen.awaiting_tap, sent: screen.sent,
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

  /** The call so far, with the typed messages where they were typed. */
  const snapshot = useCallback((reason: FixSession['reason'], heard?: CallTurn[]): FixSession | null => {
    const state = book.current;
    const turns = mergeTyped(heard?.length ? heard : state.turns, state.typedAt);
    if (!call.current || !turns.length) return null;
    return {
      sessionId: state.sessionId, mode: 'voice', turns, startedAt: state.startedAt, reason, startIds: state.startIds,
      recording: recorder.current?.summary() ?? null,
    };
  }, []);

  const start = useCallback(async () => {
    if (call.current) return;
    const state = book.current;
    Object.assign(state, {
      turns: [], typed: [], checked: new Map(), flagged: new Set(), toolCalls: 0, claimFlags: 0, startedAt: Date.now(),
      lastClientAt: 0, lastShownAt: 0, busy: false,
      sessionId: newId(), typedAt: [], startIds: new Set(latest.current.changeIds?.() ?? []),
    });
    // A new call keeps the earlier calls' words in the chat.
    Object.assign(thread.current, { earlier: thread.current.shown, times: [], calls: thread.current.calls + 1 });
    setStatus('connecting');
    setError(null);
    setCaption('');
    setWarning(null);
    setMuted(false);
    let ruby = { level: () => 0, close: () => {} };
    // Created inside the tap that started the call, so the browser lets its audio run.
    const tape = latest.current.createRecorder ? latest.current.createRecorder() : new CallRecorder();
    tape.prepare();
    recorder.current = tape;
    let connected = false;
    let failed = false;
    const rubyChars = (all: CallTurn[]) => all.filter((t) => t.role === 'ruby').reduce((n, t) => n + t.text.length, 0);
    /** The user did something: the quiet count starts over, and a hang-up not yet spoken is dropped. */
    const userActive = () => {
      const q = quiet.current;
      if (q.hanging) {
        clearTimeout(q.hanging.fallback);
        q.hanging = null;
      }
      q.watch?.activity();
    };
    activeUser.current = userActive;
    quiet.current.watch?.stop();
    quiet.current.watch = createSilenceWatch({
      checkIn: (step) => { call.current?.appendInstruction(STILL_THERE_CUES[step - 1]); },
      hangUp: () => {
        call.current?.appendInstruction(HANG_UP_CUE);
        quiet.current.hanging = {
          rubyChars: rubyChars(state.turns),
          fallback: setTimeout(() => { quiet.current.hanging = null; void call.current?.end(); }, HANG_UP_FALLBACK_MS),
        };
      },
    });
    const callbacks: CallCallbacks = {
      onState: (next) => {
        if (next === 'live' && !connected) {
          connected = true;
          setStatus('live');
          trackFixCadCallConnected();
          quiet.current.watch?.start();
        }
      },
      onTranscript: (turns) => {
        const last = turns[turns.length - 1];
        if (last?.role === 'client') {
          state.lastClientAt = Date.now();
          userActive();
        } else if (last) {
          setCaption(splitSentences(last.text).slice(-2).join(' '));
          quiet.current.watch?.rubySpoke();
          const hanging = quiet.current.hanging;
          // Her hang-up sentence has begun: end the call once it is finished.
          if (hanging && rubyChars(turns) > hanging.rubyChars) {
            clearTimeout(hanging.fallback);
            quiet.current.hanging = null;
            quiet.current.watch?.stop();
            call.current?.endAfterGoodbye();
          }
        }
        state.turns = turns;
        showThread();
        guard(turns);
      },
      onMuteChange: setMuted,
      onBusy: (busy) => { state.busy = busy; },
      onLocalStream: (mic) => tape.start(mic),
      onRemoteStream: (stream) => { tape.addRemote(stream); ruby = meter(stream); loudness.current = () => ruby.level(); },
      onError: (code) => {
        failed = true;
        setError(code);
        trackFixCadCallFailed({ code });
      },
      onEnded: (summary) => {
        stopQuiet();
        const done = connected ? snapshot(summary?.reason ?? 'user', summary?.turns) : null;
        const save = latest.current.onRecord;
        // Saved at once, with the audio parts uploaded so far (owner 2026-12-11: a page reloaded right as a
        // 5-minute call ended lost it while the save waited for the last upload). The audio finishes uploading on its own.
        if (done) save?.(done);
        void tape.stop();
        ruby.close();
        loudness.current = () => 0;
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
    const guarded = guardTools(run, () => knownText(state.turns), () => {
      state.claimFlags += 1;
      trackFixCadClaimFlagged({ rule: 'number' });
    });
    await next.start({
      language: latest.current.language,
      silenceCues: false,
      rubyLevel: () => ruby.level(),
      createSession: ({ sdp, language }) => (latest.current.createSession ?? startFixSession)({
        sdp, language, context: latest.current.getContext(), callSessionId: state.sessionId,
        onRun: (workflowId) => tape.setUploader(callAudioUploader(workflowId, state.sessionId)),
      }),
      runTool: async (name, args) => {
        state.toolCalls += 1;
        const output = await guarded(name, args);
        if (output.ok) state.lastShownAt = Date.now();
        return output;
      },
    });
  }, [guard, knownText, snapshot, showThread, stopQuiet]);

  const end = useCallback(() => { stopQuiet(); void call.current?.end(); }, [stopQuiet]);
  /** Ruby said goodbye (end_call): hangs up once she is quiet, like the sales call. False with no call. */
  const endAfterGoodbye = useCallback((): boolean => {
    if (!call.current) return false;
    stopQuiet();
    call.current.endAfterGoodbye();
    return true;
  }, [stopQuiet]);
  useEffect(() => end, [end]);

  /** A typed message. False when there is no live call to take it. */
  const say = useCallback((text: string): boolean => {
    const sent = call.current?.sendUserText(text) ?? false;
    if (sent) {
      activeUser.current();
      book.current.typed.push(text.trim());
      book.current.typedAt.push({ after: book.current.turns.length, text: text.trim() });
      showThread();
    }
    return sent;
  }, [showThread]);

  /** What the user did on screen, for Ruby ("[Screen] ..."). */
  const note = useCallback((text: string) => {
    book.current.lastShownAt = Date.now();
    call.current?.appendInstruction(`[Screen] ${text}`);
  }, []);

  const toggleMute = useCallback(() => call.current?.toggleMute(), []);

  /** The user drew, tapped or typed on the screen: the quiet count starts over. */
  const activity = useCallback(() => activeUser.current(), []);

  const voiceLevel = useCallback(() => loudness.current(), []);
  return {
    status, error, caption, warning, muted, messages, start, end, endAfterGoodbye, say, note, snapshot, toggleMute, activity, voiceLevel,
    clearWarning: () => setWarning(null),
  };
}
