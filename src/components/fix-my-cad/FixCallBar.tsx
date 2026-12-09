/**
 * The call bar of Improve My CAD, in the sales call's look: Ruby's orb, her live
 * caption, the call buttons and a type box. Nothing else stays on screen: the
 * tools and sheets open only when Ruby (or the typed guide) opens them.
 */
import { useEffect, useState } from 'react';
import { ArrowUp, Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RubyOrb } from '@/components/sales/RubyOrb';
import type { GuideChoiceId, GuideLine } from '@/lib/fix-my-cad/guide';
import type { FixCallStatus } from '@/lib/fix-my-cad/useFixCall';
import { formatClock } from '@/lib/ruby-call/call-view';
import { cn } from '@/lib/utils';

export interface FixCallBarCall {
  status: FixCallStatus;
  muted: boolean;
  toggleMute: () => void;
  end: () => void;
  start: () => Promise<void> | void;
  voiceLevel?: () => number;
}

export interface FixCallBarProps {
  /** Who is talking, e.g. "Ruby · AI", or what the typed guide is. */
  label: string;
  line: GuideLine;
  /** A short passing message, e.g. the piece is still loading. */
  notice?: string | null;
  /** The call; without it there is no orb and no call buttons (typed guide only). */
  call?: FixCallBarCall;
  onChoose: (id: GuideChoiceId) => void;
  onType: (text: string) => void;
}

const SQUARE = 'h-11 w-11 shrink-0 rounded-none p-0';

export function FixCallBar({ label, line, notice, call, onChoose, onType }: FixCallBarProps) {
  const [text, setText] = useState('');
  const live = call?.status === 'live';
  const seconds = useClock(live);

  const status = live
    ? `${label} · ${formatClock(seconds)}${call.muted ? ' · Muted' : ''}`
    : call?.status === 'connecting' ? 'Connecting…' : label;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onType(text.trim());
    setText('');
  };

  return (
    <section
      aria-label="Call with Ruby"
      className="z-30 w-full shrink-0 border-t-2 border-foreground bg-background pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-3 py-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          {call && (
            <RubyOrb
              level={live ? 0.3 : call.status === 'connecting' ? 0.15 : 0}
              calm={!live || call.muted}
              voice={call.voiceLevel}
              className="w-12 shrink-0 sm:w-14"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] uppercase leading-snug tracking-[0.2em] text-muted-foreground">{status}</p>
            <p aria-live="polite" className="mt-1 line-clamp-3 break-words text-base leading-snug">{line.say}</p>
            {notice && <p role="status" className="mt-1 text-sm text-primary">{notice}</p>}
          </div>
        </div>

        {line.choices.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {line.choices.map((choice, index) => (
              <Button
                key={choice.id}
                type="button"
                variant={index === 0 && choice.id !== 'turn' && choice.id !== 'undo' ? 'default' : 'outline'}
                onClick={() => onChoose(choice.id)}
                className={cn(
                  'h-auto min-h-11 whitespace-normal rounded-none px-4 py-2',
                  line.choices.length % 2 === 1 && index === line.choices.length - 1 && 'col-span-2',
                )}
              >
                {choice.label}
              </Button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <form onSubmit={submit} className="flex min-w-0 flex-1 gap-2">
            <input
              aria-label="Type to the guide"
              placeholder="Type a message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              className="h-11 min-w-0 flex-1 rounded-none border border-input bg-background px-3 text-base text-foreground"
            />
            <Button type="submit" variant="outline" aria-label="Say it" title="Say it" className={SQUARE}>
              <ArrowUp className="h-5 w-5" />
            </Button>
          </form>
          {call && <CallControls call={call} />}
        </div>
      </div>
    </section>
  );
}

function CallControls({ call }: { call: FixCallBarCall }) {
  if (call.status === 'live') {
    return (
      <>
        <Button
          type="button"
          variant="outline"
          aria-label={call.muted ? 'Unmute' : 'Mute'}
          title={call.muted ? 'Unmute' : 'Mute'}
          aria-pressed={call.muted}
          className={SQUARE}
          onClick={call.toggleMute}
        >
          {call.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </Button>
        <Button type="button" variant="destructive" aria-label="End call" title="End call" className={SQUARE} onClick={call.end}>
          <PhoneOff className="h-5 w-5" />
        </Button>
      </>
    );
  }
  if (call.status === 'failed' || call.status === 'ended') {
    return (
      <Button type="button" aria-label="Call Ruby" title="Call Ruby" className={SQUARE} onClick={() => void call.start()}>
        <Phone className="h-5 w-5" />
      </Button>
    );
  }
  return null;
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
