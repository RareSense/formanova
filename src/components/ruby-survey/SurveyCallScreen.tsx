/**
 * The participant's call: the sales call's look (orb, captions, mute, end, typing), and a side card only while
 * Ruby shows something. The call is saved when it ends, and on a page close mid-call.
 */
import { useEffect, useState } from 'react';
import { Phone, Send, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RubyOrb } from '@/components/sales/RubyOrb';
import { RUBY_FRAME, RubyCallButtons, RubyLanguageSelect, RubyLiveCaption } from '@/components/sales/RubyCallParts';
import type { CallLanguage } from '@/lib/ruby-call/sales-call-api';
import type { CallErrorCode } from '@/lib/ruby-call/webrtc-call';
import { buildSurveyCallRecord, retrySurveyCalls, saveSurveyCall, saveSurveyCallOnPageHide } from '@/lib/ruby-survey/survey-call-record';
import { useSurveyCall } from '@/lib/ruby-survey/useSurveyCall';
import type { SurveyCallOptions } from '@/lib/ruby-survey/useSurveyCall';

const ERRORS: Record<CallErrorCode, string> = {
  mic_denied: 'Microphone blocked. Allow it in the address bar, then try again.',
  mic_missing: 'No microphone found.',
  unsupported: 'This browser cannot call. Try Chrome, Safari or Firefox.',
  connection_lost: 'Connection lost.',
  no_answer: 'Ruby did not pick up. Try again.',
  start_failed: 'Could not start. Try again.',
};

interface Props {
  token: string;
  userId: string;
  personName: string | null;
  maxMinutes: number;
  languages: CallLanguage[];
  startLanguage: string;
  /** Test seams, passed to the call hook. */
  seams?: Pick<SurveyCallOptions, 'createCall' | 'createSession' | 'createRecorder'>;
}

export function SurveyCallScreen({ token, userId, personName, maxMinutes, languages, startLanguage, seams }: Props) {
  const [language, setLanguage] = useState(startLanguage);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const call = useSurveyCall({
    token, maxMinutes, ...seams,
    onRecord: (session) => { void saveSurveyCall(userId, buildSurveyCallRecord(session)); },
  });
  const { status, panel } = call;
  const live = status === 'live';
  const inCall = status === 'connecting' || live;

  useEffect(() => { void retrySurveyCalls(userId); }, [userId]);
  const { snapshot } = call;
  useEffect(() => {
    const hide = () => {
      const now = snapshot('page_closed');
      if (now) saveSurveyCallOnPageHide(userId, buildSurveyCallRecord(now));
    };
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, [snapshot, userId]);

  const orbLevel = call.speaker === 'ruby' ? 0.6 : call.speaker === 'client' ? 0.25 : status === 'connecting' ? 0.15 : 0;
  const send = () => {
    if (text.trim() && call.say(text)) setText('');
  };

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col items-center justify-center gap-6 px-4 py-8 lg:flex-row lg:items-stretch">
      <section aria-label="Call with Ruby"
        className={`${RUBY_FRAME} flex w-full max-w-[400px] flex-col items-center justify-center px-6 py-10 text-center lg:min-h-[640px]`}>
        <RubyOrb level={orbLevel} calm={call.muted || status === 'ended' || status === 'failed'} voice={call.voiceLevel} className="w-44 sm:w-52" />

        <div className="mt-6 space-y-2">
          {status === 'idle' && (
            <>
              <h1 className="font-display text-4xl uppercase leading-none tracking-wide">{personName ? `Hi ${personName}` : 'Talk to Ruby'}</h1>
              <p className="text-base text-muted-foreground">About {maxMinutes} min</p>
            </>
          )}
          {inCall && <p role="status" className="font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground">
            {status === 'connecting' ? 'Connecting…' : call.muted ? 'Muted' : 'Live'}
          </p>}
          {status === 'ended' && <p className="text-lg">Thank you.</p>}
        </div>

        {status === 'idle' && (
          <div className="mt-8 flex w-full max-w-[16rem] flex-col gap-4">
            <RubyLanguageSelect languages={languages} value={language} onChange={setLanguage} />
            <Button size="lg" className="h-14 w-full px-6 text-base" onClick={() => void call.start(language)}>
              <Phone className="mr-2 h-5 w-5" aria-hidden="true" /> Start
            </Button>
          </div>
        )}

        {inCall && (
          <div className="mt-4 w-full space-y-6">
            <RubyLiveCaption turns={call.turns} />
            <RubyCallButtons staged={false} live={live} muted={call.muted} onMute={call.toggleMute} onEnd={call.end}
              chat={{ on: typing, toggle: () => setTyping((t) => !t) }} />
            {typing && (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <Input aria-label="Type to Ruby" value={text} maxLength={1000} placeholder="Type here" onChange={(e) => setText(e.target.value)} />
                <Button type="submit" size="icon" aria-label="Send" disabled={!live || !text.trim()}><Send className="h-4 w-4" /></Button>
              </form>
            )}
          </div>
        )}

        {status === 'failed' && (
          <div className="mt-8 w-full max-w-sm space-y-4">
            <p role="alert" className="text-sm text-destructive">{ERRORS[call.error ?? 'start_failed']}</p>
            <Button size="lg" className="w-full px-6" onClick={() => void call.start(language)}>Try again</Button>
          </div>
        )}
      </section>

      {panel && inCall && (
        <aside aria-label={panel.title} className={`${RUBY_FRAME} relative w-full max-w-[400px] animate-fade-in p-6 lg:max-w-[420px] lg:self-center`}>
          <Button variant="ghost" size="icon" className="absolute right-2 top-2" aria-label="Close" onClick={call.closePanel}>
            <X className="h-4 w-4" />
          </Button>
          <h2 className="pr-10 font-display text-2xl uppercase tracking-wide">{panel.title}</h2>
          <ul className="mt-5 space-y-3">
            {panel.items.map((item, i) => (
              <li key={i} className="border border-border px-4 py-3 text-base leading-relaxed">{item}</li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}
