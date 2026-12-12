/**
 * Ruby's side of Improve My CAD: the sales call card (same frame, orb, call
 * buttons, live caption and language picker, shared with the sales panel). At
 * the start it is the card alone, orb in the middle, her words as the live
 * caption (Captions button turns them off; Chat, in the same row once the call
 * is live, opens the thread and the type box). Once the 3D view is open it moves to the side (desktop) or under the
 * piece (phone): the thread like a messenger, her words on the left, theirs and
 * their marked pictures (with a comment box) on the right. No explainer text:
 * Ruby says what the call is for herself (owner 2026-12-10).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowUp, Box, Phone, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RUBY_DESK_FRAME, RUBY_FRAME, RubyCallButtons, RubyLanguageSelect, RubyLiveCaption } from '@/components/sales/RubyCallParts';
import type { CallLanguage } from '@/lib/ruby-call/sales-call-api';
import { AnnotationBubble, EnlargedPicture, type Annotation } from './AnnotationBubble';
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
  /** Her words as the live caption on the card alone; on by default. */
  captions?: { on: boolean; toggle: () => void };
  /** The sales language picker. */
  language?: { languages: CallLanguage[]; value: string; onChange: (code: string) => void };
  /** Shown when Ruby asked to open the 3D view (or there is no call): the user's Yes. */
  onOpenView?: () => void;
  /** The open-view button's words: "Yes, open 3D" while Ruby asks, else "Open 3D view". */
  openViewLabel?: string;
  /** The End button; defaults to the call's own end. */
  onEnd?: () => void;
  /** Their marked pictures, in the thread where they were added. */
  annotations?: Annotation[];
  onComment?: (id: string, text: string) => void;
  onCommentDone?: (id: string) => void;
  onDelete?: (id: string) => void;
  /** The last deleted marked picture, until Undo or the next delete. */
  deleted?: { n: number } | null;
  onUndoDelete?: () => void;
  /** A marked picture shown big (Ruby or the user opened it). */
  big?: string | null;
  onBig?: (id: string | null) => void;
  /** The submit card, in the thread where it was opened (the only place the submit step lives). */
  card?: { node: ReactNode; at: number } | null;
}

const BUBBLE = 'max-w-[85%] whitespace-pre-wrap break-words px-3 py-2 text-base leading-snug';

export function FixChat(props: FixChatProps) {
  const { intro, label, messages, tail, notice, call, onChoose, onType, onBack, captions, language } = props;
  const [text, setText] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const live = call?.status === 'live';
  // The card alone on a call: the caption instead of the thread, unless they open the chat (a Yes / No card still shows).
  const typedOnly = call?.status === 'failed' || call?.status === 'ended';
  const captioned = intro && Boolean(call) && !chatOpen && !typedOnly;
  const annotations = props.annotations ?? [];
  const big = annotations.find((a) => a.id === props.big);
  const turns = messages.map((m) => ({ role: m.from === 'user' ? ('client' as const) : ('ruby' as const), text: m.text }));
  const seconds = useClock(live);
  const thread = useRef<HTMLDivElement>(null);

  const status = live
    ? `${formatClock(seconds)}${call.muted ? ' · Muted' : ''}`
    : call?.status === 'connecting' || call?.status === 'idle' ? 'Connecting…' : label;

  // The newest words are always in sight, like a messenger.
  const last = messages[messages.length - 1];
  useEffect(() => {
    const box = thread.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length, last?.text, tail?.say, tail?.choices.length, annotations.length, chatOpen, props.card?.at]);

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
      className={intro ? (chatOpen ? 'w-20' : 'w-40 sm:w-48') : 'w-10 shrink-0'}
    />
  );
  const buttons = call && (live ? (
    <RubyCallButtons
      staged={!intro}
      live
      muted={call.muted}
      onMute={call.toggleMute}
      onEnd={props.onEnd ?? call.end}
      captions={intro ? captions : undefined}
      // Only on the card alone: beside the 3D view the thread is always open.
      chat={intro ? { on: chatOpen, toggle: () => setChatOpen((on) => !on) } : undefined}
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
        <div className={cn('flex flex-col items-center gap-4 px-6 pb-6 pt-14', captioned ? 'min-h-0 flex-1 justify-center' : 'shrink-0')}>
          <Button
            type="button"
            variant="ghost"
            aria-label="Close Revise My CAD"
            onClick={onBack}
            className="absolute left-2 top-2 h-11 rounded-none px-4 font-mono text-[10px] uppercase tracking-[0.2em]"
          >
            <ArrowLeft className="h-4 w-4 sm:mr-1.5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Back</span>
          </Button>
          {orb}
          <p role="status" className="font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground">{status}</p>
          {language && (
            <RubyLanguageSelect languages={language.languages} value={language.value} onChange={language.onChange} className="h-11 w-48" />
          )}
          {captioned && (captions?.on ?? true) && <RubyLiveCaption turns={turns} className="flex w-full text-center" />}
          {/* Owner 2026-12-10: nothing under "Connecting…"; Chat sits in the call row once live. */}
          {buttons}
          {props.onOpenView && (
            <Button type="button" className="h-11 rounded-none px-6" onClick={props.onOpenView}>
              <Box className="mr-2 h-5 w-5" aria-hidden="true" />
              {props.openViewLabel ?? 'Yes, open 3D'}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-2">
          <Button
            type="button"
            variant="ghost"
            aria-label="Close Revise My CAD"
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

      <div ref={thread} aria-live="polite" className={cn('flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain px-3', captioned ? 'shrink-0 py-0' : 'flex-1 py-3')}>
        {/* On the card alone (captions) only the submit card shows, like her Yes / No card. */}
        {captioned && props.card?.node}
        {!captioned && inOrder(messages, annotations, props.card?.at).map((item) => ('card' in item ? (
          <div key={item.id} className="flex flex-col">{props.card?.node}</div>
        ) : 'picture' in item ? (
          <AnnotationBubble
            key={item.id}
            item={item}
            onComment={(value) => props.onComment?.(item.id, value)}
            onCommentDone={() => props.onCommentDone?.(item.id)}
            onDelete={() => props.onDelete?.(item.id)}
            onEnlarge={() => props.onBig?.(item.id)}
          />
        ) : (
          <p
            key={item.id}
            className={cn(BUBBLE, item.from === 'ruby'
              ? 'self-start border border-border bg-muted text-foreground'
              : 'self-end bg-foreground text-background')}
          >
            {item.text}
          </p>
        )))}
        {!captioned && props.deleted && (
          <p role="status" className="flex items-center gap-2 self-end text-sm text-muted-foreground">
            Marked picture {props.deleted.n} deleted.
            <Button type="button" variant="outline" aria-label="Undo delete" className="h-9 rounded-none px-4" onClick={props.onUndoDelete}>
              <Undo2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Undo
            </Button>
          </p>
        )}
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
      {!captioned && <form onSubmit={submit} className="flex shrink-0 gap-2 border-t border-border p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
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
      </form>}
      {big && <EnlargedPicture src={big.picture} label={`Marked picture ${big.n}`} onClose={() => props.onBig?.(null)} />}
    </section>
  );
}

/** Her and their words with their marked pictures and the submit card, oldest first. */
function inOrder(messages: ChatMessage[], annotations: Annotation[], cardAt?: number): (ChatMessage | Annotation | { id: string; at: number; card: true })[] {
  const card = cardAt === undefined ? [] : [{ id: 'submit-card', at: cardAt, card: true as const }];
  return [...messages, ...annotations, ...card]
    .map((item, i) => ({ item, i }))
    .sort((a, b) => a.item.at - b.item.at || a.i - b.i)
    .map(({ item }) => item);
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
