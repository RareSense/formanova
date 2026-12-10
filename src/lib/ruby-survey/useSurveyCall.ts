/**
 * The live survey call: the same call engine and recorder as sales (WebRTCCall, CallRecorder), its own session,
 * tools, side panel, time limit and survey_ events. The words are saved and the audio uploaded like a sales call.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { trackSurveyCallConnected, trackSurveyCallEnded, trackSurveyCallFailed, trackSurveyCallStarted } from '@/lib/posthog-events';
import { CallRecorder } from '@/lib/ruby-call/call-recorder';
import { callAudioUploader } from '@/lib/ruby-call/sales-call-api';
import { WebRTCCall, type CallCallbacks, type CallErrorCode, type CallTurn } from '@/lib/ruby-call/webrtc-call';
import { newId } from '@/lib/fix-my-cad/id';
import { startSurveySession } from '@/lib/ruby-survey-api';
import type { SurveySession } from './survey-call-record';
import { createSurveyTools, type SidePanel } from './survey-tools';

export type SurveyCallStatus = 'idle' | 'connecting' | 'live' | 'ended' | 'failed';

/** Said to Ruby when the time is up; the page hangs up itself a minute later if she has not. */
export const TIME_UP_NOTE = '[Page] The agreed time is up. Read back the 2 or 3 key points in one sentence, thank them, say goodbye and end the call.';
const TIME_UP_GRACE_MS = 60_000;

export interface SurveyCallOptions {
  token: string;
  maxMinutes: number;
  onRecord?: (session: SurveySession) => void;
  /** Test seams. */
  createCall?: (callbacks: CallCallbacks) => WebRTCCall;
  createSession?: typeof startSurveySession;
  createRecorder?: () => CallRecorder;
}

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

export function useSurveyCall(options: SurveyCallOptions) {
  const [status, setStatus] = useState<SurveyCallStatus>('idle');
  const [error, setError] = useState<CallErrorCode | null>(null);
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState<'ruby' | 'client' | null>(null);
  const [panel, setPanel] = useState<SidePanel | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const call = useRef<WebRTCCall | null>(null);
  const recorder = useRef<CallRecorder | null>(null);
  const loudness = useRef<() => number>(() => 0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const book = useRef({ sessionId: '', startedAt: 0, toolCalls: 0, typed: 0, timeUp: false });

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };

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

  /** The call so far, for a save when the page closes mid-call. */
  const snapshot = useCallback((reason: SurveySession['reason']): SurveySession | null => {
    const engine = call.current;
    const heard = engine?.getTurns() ?? [];
    if (!engine || !heard.length) return null;
    const state = book.current;
    return { token: latest.current.token, sessionId: state.sessionId, turns: heard, startedAt: state.startedAt, endedAt: Date.now(),
      reason, recording: recorder.current?.summary() ?? null };
  }, []);

  const start = useCallback(async (language: string) => {
    if (call.current) return;
    const state = book.current;
    Object.assign(state, { sessionId: newId(), startedAt: Date.now(), toolCalls: 0, typed: 0, timeUp: false });
    setStatus('connecting');
    setError(null);
    setTurns([]);
    setPanel(null);
    setMuted(false);
    let ruby = { level: () => 0, close: () => {} };
    // Made inside the tap that started the call, so the browser lets its audio run.
    const tape = latest.current.createRecorder ? latest.current.createRecorder() : new CallRecorder();
    tape.prepare();
    recorder.current = tape;
    let connected = false;
    let failed = false;
    const callbacks: CallCallbacks = {
      onState: (next) => {
        if (next !== 'live' || connected) return;
        connected = true;
        setStatus('live');
        trackSurveyCallConnected({ connect_ms: Date.now() - state.startedAt });
        const minutes = Math.max(1, latest.current.maxMinutes || 10);
        timers.current.push(setTimeout(() => {
          state.timeUp = true;
          call.current?.appendInstruction(TIME_UP_NOTE);
          timers.current.push(setTimeout(() => { void call.current?.end(); }, TIME_UP_GRACE_MS));
        }, minutes * 60_000));
      },
      onTranscript: (all) => setTurns([...all]),
      onActivity: (who) => setSpeaker(who),
      onMuteChange: setMuted,
      onLocalStream: (mic) => tape.start(mic),
      onRemoteStream: (stream) => { tape.addRemote(stream); ruby = meter(stream); loudness.current = () => ruby.level(); },
      onError: (code) => {
        failed = true;
        setError(code);
        trackSurveyCallFailed({ code });
      },
      onEnded: (summary) => {
        clearTimers();
        const heard = summary?.turns ?? [];
        if (connected && heard.length) {
          latest.current.onRecord?.({
            token: latest.current.token, sessionId: state.sessionId, turns: heard, startedAt: state.startedAt, endedAt: Date.now(),
            reason: state.timeUp && summary?.reason !== 'ruby_closed' ? 'time_up' : summary?.reason ?? 'user',
            recording: tape.summary(),
          });
        }
        void tape.stop();
        ruby.close();
        loudness.current = () => 0;
        call.current = null;
        setSpeaker(null);
        setStatus(failed ? 'failed' : 'ended');
        if (connected) {
          trackSurveyCallEnded({ seconds: Math.round((Date.now() - state.startedAt) / 1000), tool_calls: state.toolCalls, typed: state.typed });
        }
      },
    };
    const next = latest.current.createCall ? latest.current.createCall(callbacks) : new WebRTCCall(callbacks);
    call.current = next;
    trackSurveyCallStarted({ language });
    const run = createSurveyTools({
      show: setPanel,
      clear: () => setPanel(null),
      endCall: () => {
        if (!call.current) return false;
        call.current.endAfterGoodbye();
        return true;
      },
    });
    await next.start({
      language,
      rubyLevel: () => ruby.level(),
      createSession: ({ sdp, language: lang }) => (latest.current.createSession ?? startSurveySession)({
        token: latest.current.token, sdp, language: lang, callSessionId: state.sessionId,
        onRun: (workflowId) => tape.setUploader(callAudioUploader(workflowId, state.sessionId)),
      }),
      runTool: (name, args) => {
        state.toolCalls += 1;
        return run(name, args);
      },
    });
  }, []);

  const end = useCallback(() => { clearTimers(); void call.current?.end(); }, []);
  useEffect(() => end, [end]);

  /** A typed message; false when there is no live call to take it. */
  const say = useCallback((text: string): boolean => {
    const sent = call.current?.sendUserText(text) ?? false;
    if (sent) book.current.typed += 1;
    return sent;
  }, []);

  return {
    status, error, turns, muted, speaker, panel, start, end, say, snapshot,
    toggleMute: useCallback(() => call.current?.toggleMute(), []),
    closePanel: useCallback(() => setPanel(null), []),
    voiceLevel: useCallback(() => loudness.current(), []),
  };
}
