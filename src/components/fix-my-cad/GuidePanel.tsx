/**
 * The assistant panel: the live Ruby call (see useFixVoice), or the typed guide
 * (lib/fix-my-cad/guide.ts) when there is no call. Desktop: drag by the header, bigger,
 * hide. Phone: a bottom panel that never covers the piece.
 */
import { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Maximize2, MessageSquare, Minimize2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { GuideChoiceId, GuideLine } from '@/lib/fix-my-cad/guide';
import { cn } from '@/lib/utils';

export interface GuidePanelProps {
  phone: boolean;
  line: GuideLine;
  /** A short passing message, e.g. the piece is still loading. */
  notice?: string | null;
  /** "Your marks are saved", or that they are not yet. */
  status?: string | null;
  /** Set by the call; without them this is the typed guide. */
  title?: string;
  subtitle?: string;
  /** Call buttons (mute, end, call again). */
  controls?: React.ReactNode;
  onChoose: (id: GuideChoiceId) => void;
  onType: (text: string) => void;
  onClose: () => void;
}

const ICON = 'flex h-11 w-11 shrink-0 items-center justify-center border border-border text-foreground';

export function GuidePanel({
  phone, line, notice, status, title = 'Guide', subtitle = 'Typed guide. Voice calls are not available yet.', controls,
  onChoose, onType, onClose,
}: GuidePanelProps) {
  const [big, setBig] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [text, setText] = useState('');
  const [place, setPlace] = useState<{ x: number; y: number } | null>(null);
  const panel = useRef<HTMLElement>(null);
  const grab = useRef<{ x: number; y: number } | null>(null);

  const startDrag = (e: React.PointerEvent) => {
    if (phone || (e.target as HTMLElement).closest('button')) return;
    const r = panel.current!.getBoundingClientRect();
    grab.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const dragTo = (e: React.PointerEvent) => {
    if (!grab.current) return;
    const r = panel.current!.getBoundingClientRect();
    setPlace({
      x: Math.max(0, Math.min(window.innerWidth - r.width, e.clientX - grab.current.x)),
      y: Math.max(0, Math.min(window.innerHeight - r.height, e.clientY - grab.current.y)),
    });
  };
  // A size change goes back to the corner, so a dragged panel cannot grow off screen.
  const resize = () => { setBig(!big); setHidden(false); setPlace(null); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onType(text.trim());
    setText('');
  };

  return (
    <section
      ref={panel}
      aria-label={title}
      style={!phone && place ? { left: place.x, top: place.y, right: 'auto', bottom: 'auto' } : undefined}
      className={cn(
        'z-30 flex flex-col border-border bg-card text-card-foreground',
        phone
          ? cn('relative w-full shrink-0 border-t pb-[env(safe-area-inset-bottom,0px)]', big ? 'max-h-[70dvh]' : 'max-h-[42dvh]')
          : cn('fixed bottom-4 right-4 max-h-[calc(100dvh-6rem)] border shadow-2xl', big ? 'w-[520px]' : 'w-[400px]'),
      )}
    >
      <header
        onPointerDown={startDrag}
        onPointerMove={dragTo}
        onPointerUp={() => { grab.current = null; }}
        className={cn('flex shrink-0 items-center gap-2 p-2', !phone && 'cursor-grab touch-none select-none active:cursor-grabbing')}
      >
        <MessageSquare className="ml-1 h-5 w-5 shrink-0 text-primary" />
        <div className="mr-auto min-w-0">
          <h2 className="font-display text-xl uppercase leading-none tracking-[0.08em]">{title}</h2>
          <p className="text-[11px] leading-tight text-muted-foreground">{subtitle}</p>
        </div>
        <button type="button" className={ICON} onClick={resize} aria-label={big ? 'Smaller guide' : 'Bigger guide'} title={big ? 'Smaller' : 'Bigger'}>
          {big ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
        <button type="button" className={ICON} onClick={() => setHidden(!hidden)} aria-label={hidden ? 'Show guide' : 'Hide guide'} title={hidden ? 'Show' : 'Hide'}>
          {hidden ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        <button type="button" className={ICON} onClick={onClose} aria-label="Close Improve My CAD" title="Close">
          <X className="h-4 w-4" />
        </button>
      </header>

      {!hidden && (
        <div className="min-h-0 overflow-y-auto px-3 pb-3">
          <p aria-live="polite" className={cn('break-words leading-snug', big ? 'text-2xl' : 'text-base')}>{line.say}</p>
          {notice && <p role="status" className="mt-1 text-sm text-primary">{notice}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            {line.choices.map((choice, index) => (
              <Button
                key={choice.id}
                type="button"
                // Going back is never the highlighted button.
                variant={index === 0 && choice.id !== 'turn' && choice.id !== 'undo' ? 'default' : 'outline'}
                onClick={() => onChoose(choice.id)}
                className={cn(
                  'h-auto min-h-11 whitespace-normal px-3 py-2',
                  line.choices.length % 2 === 1 && index === line.choices.length - 1 && 'col-span-2',
                )}
              >
                {choice.label}
              </Button>
            ))}
          </div>
          <form onSubmit={submit} className="mt-2 flex gap-2">
            <input
              aria-label="Type to the guide"
              placeholder="Type here"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              className="h-11 min-w-0 flex-1 border border-input bg-background px-3 text-base text-foreground"
            />
            <Button type="submit" variant="outline" className="h-11 px-4">Say it</Button>
          </form>
          {controls && <div className="mt-2 grid grid-cols-2 gap-2">{controls}</div>}
          {status && <p className="mt-2 text-xs text-muted-foreground">{status}</p>}
        </div>
      )}
    </section>
  );
}
