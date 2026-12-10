/**
 * Ruby's side of Improve My CAD: the sales call card (same frame, orb and call
 * buttons, reused from the sales panel) with the conversation as a chat, like
 * WhatsApp: her words on the left, the user's on the right, a type box at the
 * bottom while the voice goes on. At the start it is the sales call card alone,
 * the orb big in the middle; once the piece shows it moves to the side (desktop)
 * or under the piece (phone) and the orb gets small. While the card is alone her
 * words show as the sales live caption (with its Captions button); once the
 * piece shows they continue in the thread (owner 2026-12-10).
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUp, Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RUBY_DESK_FRAME, RUBY_FRAME, RubyCallButtons, RubyLiveCaption } from '@/components/sales/RubyCallParts';
import { RubyOrb } from '@/components/sales/RubyOrb';
import type { ChatMessage } from '@/lib/fix-my-cad/chat';
import type { GuideChoiceId, GuideLine } from '@/lib/fix-my-cad/guide';
import type { FixCallStatus } from '@/lib/fix-my-cad/useFixCall';
import { formatClock } from '@/lib/ruby-call/call-view';
import { cn } from '@/lib/utils';

export interface FixChatCall {
  status: FixCallStatus;
  muted: boolean;
  toggleMute: () => void;
  end: () => void;
  start: () => Promise<void> | void;
  voiceLevel?: () => number;
}

export interface FixChatProps {
  /** The opening: the call card alone, centred, orb big. */
  intro: boolean;
  /** Who is talking, e.g. "Ruby · AI", or what the typed guide is. */
  label: string;
  messages: ChatMessage[];
  /** Shown after the thread: her Yes / No card, "typing", or the guide's line. */
  tail: GuideLine | null;
  /** A short passing message, e.g. a save problem. */
  notice?: string | null;
  /** The call; without it there is no orb and no call buttons (typed guide only). */
  call?: FixChatCall;
  onChoose: (id: GuideChoiceId) => void;
  onType: (text: string) => void;
  onBack: () => void;
}

const BUBBLE = 'max-w-[85%] whitespace-pre-wrap break-words px-3 py-2 text-base leading-snug';

export function FixChat({ intro, label, messages, tail, notice, call, onChoose, onType, onBack }: FixChatProps) {
  const [text, setText] = useState('');
  const [captionsOn, setCaptionsOn] = useState(true);
  const live = call?.status === 'live';
  // The opening on a call: the caption instead of the thread (a Yes / No card still shows).
  const captioned = intro && Boolean(call);
  const turns = messages.map((m) => ({ role: m.from === 'user' ? ('client' as const) : ('ruby' as const), text: m.text }));
  const seconds = useClock(live);
  const thread = useRef<HTMLDivElement>(null);

  const status = live
    ? `${label} · ${formatClock(seconds)}${call.muted ? ' · Muted' : ''}`
    : call?.status === 'connecting' ? 'Connecting…' : label;

  // The newest words are always in sight, like a messenger.
  const last = messages[messages.length - 1];
  useEffect(() => {
    const box = thread.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length, last?.text, tail?.say, tail?.choices.length]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onType(text.trim());
    setText('');
  };

  const orb = call && (
    <RubyOrb
      level={live ? 0.3 : call.status === 'connecting' ? 0.15 : 0}
      calm={!live || call.muted}
      voice={call.voiceLevel}
      className={intro ? 'w-40 sm:w-48' : 'w-10 shrink-0'}
    />
  );
  const buttons = call && (live ? (
    <RubyCallButtons
      staged={!intro}
      live
      muted={call.muted}
      onMute={call.toggleMute}
      onEnd={call.end}
      captions={intro ? { on: captionsOn, toggle: () => setCaptionsOn((on) => !on) } : undefined}
    />
  ) : call.status === 'failed' || call.status === 'ended' ? (
    <Button type="button" aria-label="Call Ruby" title="Call Ruby" className={intro ? 'h-[60px] w-[60px] rounded-none p-0' : 'h-11 w-11 shrink-0 rounded-none p-0'} onClick={() => void call.start()}>
      <Phone className="h-5 w-5" />
    </Button>
  ) : null);

  return (
    <section
      aria-label="Call with Ruby"
      data-testid="fix-chat"
      className={cn(
        'relative z-30 flex min-h-0 min-w-0 flex-col overflow-hidden',
        intro
          ? `${RUBY_FRAME} mx-auto my-auto h-[min(640px,calc(100dvh-2rem))] w-[calc(100%-2rem)] max-w-[400px] lg:h-[min(900px,94dvh)]`
          : `${RUBY_DESK_FRAME} h-[40dvh] w-full shrink-0 border-t-2 border-foreground lg:order-first lg:h-[min(900px,94dvh)] lg:w-[380px] lg:border-t-2`,
      )}
    >
      {intro ? (
        <div className="flex shrink-0 flex-col items-center gap-4 px-6 pb-2 pt-14">
          <Button
            type="button"
            variant="ghost"
            aria-label="Close Improve My CAD"
            onClick={onBack}
            className="absolute left-2 top-2 h-11 rounded-none px-4 font-mono text-[10px] uppercase tracking-[0.2em]"
          >
            <ArrowLeft className="h-4 w-4 sm:mr-1.5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Back</span>
          </Button>
          {orb}
          <p role="status" className="font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground">{status}</p>
          {captioned && captionsOn && <RubyLiveCaption turns={turns} className="flex w-full text-center" />}
          {buttons}
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-2">
          <Button
            type="button"
            variant="ghost"
            aria-label="Close Improve My CAD"
            title="Close"
            onClick={onBack}
            className="h-11 w-11 shrink-0 rounded-none p-0"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Button>
          {orb}
          <p role="status" className="min-w-0 flex-1 truncate font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{status}</p>
          {buttons}
        </div>
      )}

      <div ref={thread} aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3 py-3">
        {!captioned && messages.map((m) => (
          <p
            key={m.id}
            className={cn(BUBBLE, m.from === 'ruby'
              ? 'self-start border border-border bg-muted text-foreground'
              : 'self-end bg-foreground text-background')}
          >
            {m.text}
          </p>
        ))}
        {tail && (!captioned || tail.choices.length > 0) && (
          <div className="flex max-w-[85%] flex-col gap-2 self-start">
            <p className={cn(BUBBLE, 'max-w-full border border-border bg-muted text-foreground')}>{tail.say}</p>
            {tail.choices.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {tail.choices.map((choice, index) => (
                  <Button
                    key={choice.id}
                    type="button"
                    variant={index === 0 && choice.id !== 'turn' && choice.id !== 'undo' ? 'default' : 'outline'}
                    onClick={() => onChoose(choice.id)}
                    className={cn(
                      'h-auto min-h-11 whitespace-normal rounded-none px-4 py-2',
                      tail.choices.length % 2 === 1 && index === tail.choices.length - 1 && 'col-span-2',
                    )}
                  >
                    {choice.label}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {notice && <p role="status" className="shrink-0 px-3 pb-1 text-sm text-primary">{notice}</p>}
      <form onSubmit={submit} className="flex shrink-0 gap-2 border-t border-border p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
        <input
          aria-label="Type to the guide"
          placeholder="Type a message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          className="h-11 min-w-0 flex-1 rounded-none border border-input bg-background px-3 text-base text-foreground"
        />
        <Button type="submit" aria-label="Say it" title="Say it" className="h-11 w-11 shrink-0 rounded-none p-0">
          <ArrowUp className="h-5 w-5" />
        </Button>
      </form>
    </section>
  );
}

/** Seconds since the call went live, like the sales call clock. */
function useClock(running: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    setSeconds(0);
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return seconds;
}
