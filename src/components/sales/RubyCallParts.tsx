/**
 * The parts of Ruby's call card that the sales call and Improve My CAD share
 * (owner 2026-12-10: Improve opens "that same panel"): the card frame, the
 * live caption, the language picker and the mute / captions / end buttons.
 */
import { Captions, MessageSquare, Mic, MicOff, PhoneOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { currentCaption } from '@/lib/ruby-call/call-view';
import type { CallLanguage } from '@/lib/ruby-call/sales-call-api';
import type { CallTurn } from '@/lib/ruby-call/webrtc-call';

/** The sales call's language picker. */
export function RubyLanguageSelect({ languages, value, onChange, className = 'h-11' }: {
  languages: CallLanguage[];
  value: string;
  onChange: (code: string) => void;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id="ruby-language" aria-label="Language" className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="z-[200]">
        {languages.map((l) => (
          <SelectItem key={l.code} value={l.code}>
            {l.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const FADE = 'linear-gradient(to bottom, transparent, #000 45%)';

/** Eva's live caption: the line being spoken now, faded in at the bottom of a fixed-height box. */
export function RubyLiveCaption({ turns, large = false, className = 'flex' }: {
  turns: Pick<CallTurn, 'role' | 'text'>[];
  large?: boolean;
  /** Its display, e.g. "hidden lg:flex" beside a panel. */
  className?: string;
}) {
  const caption = currentCaption(turns);
  return (
    <div
      aria-label="Live captions"
      aria-live="polite"
      className={`${className} h-28 flex-col justify-end overflow-hidden leading-relaxed ${large ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'}`}
      style={{ maskImage: FADE, WebkitMaskImage: FADE }}
    >
      {caption && (
        <p key={caption.index} className={`animate-fade-in break-words ${caption.turn.role === 'ruby' ? 'text-foreground' : 'text-muted-foreground'}`}>
          {caption.turn.text.trim()}
        </p>
      )}
    </div>
  );
}

/** FormaNova look: square corners, black border and the same hard gold shadow as the Done For You card (owner, 2026-11-06). */
export const RUBY_FRAME = 'border-2 border-foreground bg-background shadow-[4px_4px_0_hsl(var(--formanova-hero-accent)/0.6)]';
/** On a phone, like Eva: no frame, the card fills the screen; the frame from lg up. */
export const RUBY_DESK_FRAME = 'bg-background lg:border-2 lg:border-foreground lg:shadow-[4px_4px_0_hsl(var(--formanova-hero-accent)/0.6)]';

export interface RubyCallButtonsProps {
  /** Small buttons beside a panel; big ones when the call card is alone. */
  staged: boolean;
  live: boolean;
  muted: boolean;
  onMute: () => void;
  onEnd: () => void;
  /** The captions button; left out where the words are always on screen. */
  captions?: { on: boolean; toggle: () => void };
  /** The chat (type) button, in the same row; left out where the thread is always on screen. */
  chat?: { on: boolean; toggle: () => void };
}

/** Eva's controls: square icon buttons, the end button a little wider. */
export function RubyCallButtons({ staged, live, muted, onMute, onEnd, captions, chat }: RubyCallButtonsProps) {
  const roundBtn = staged ? 'h-11 w-11 lg:h-12 lg:w-12' : 'h-[60px] w-[60px]';
  const endBtn = staged ? 'h-11 w-14 lg:h-12' : 'h-[60px] w-[72px]';
  return (
    <div className={`flex items-center justify-center ${staged ? 'gap-2' : 'gap-5'}`}>
      <Button
        variant="outline"
        title={muted ? 'Unmute' : 'Mute'}
        aria-label={muted ? 'Unmute' : 'Mute'}
        className={`${roundBtn} shrink-0 rounded-none p-0`}
        disabled={!live}
        aria-pressed={muted}
        onClick={onMute}
      >
        {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
      </Button>
      {captions && (
        <Button
          variant="outline"
          title="Captions"
          aria-label="Captions"
          className={`${roundBtn} shrink-0 rounded-none p-0 ${staged ? 'hidden lg:inline-flex' : ''}`}
          disabled={!live}
          aria-pressed={captions.on}
          onClick={captions.toggle}
        >
          <Captions className="h-6 w-6" />
        </Button>
      )}
      {chat && (
        <Button
          variant="outline"
          title="Chat"
          aria-label="Chat"
          className={`${roundBtn} shrink-0 rounded-none p-0`}
          aria-pressed={chat.on}
          onClick={chat.toggle}
        >
          <MessageSquare className="h-6 w-6" />
        </Button>
      )}
      <Button
        variant="destructive"
        title="End call"
        aria-label="End call"
        className={`${endBtn} shrink-0 rounded-none p-0`}
        onClick={onEnd}
      >
        <PhoneOff className="h-6 w-6" />
      </Button>
    </div>
  );
}
