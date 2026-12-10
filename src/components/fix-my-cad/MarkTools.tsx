/**
 * Circle, Arrow, Point, Text, Undo, More and Close (owner 2026-12-10: Text on the
 * main row). Pen, Eraser, Thick and the colours stay behind "More".
 * Desktop: always on screen beside the piece, greyed while it turns. Phone
 * (owner 2026-12-10): at the top, over the piece, hidden while it turns (only
 * the short hint shows) and shown once it is still, so the piece gets the
 * screen. Over the piece, so it never resizes it (a resize counts as moving).
 * Picking a tool draws on the view the screen already holds.
 */
import { ArrowUpRight, Circle, Eraser, MapPin, Minus, MoreHorizontal, Pencil, Type, Undo2, X } from 'lucide-react';
import { MARK_COLOURS } from '@/lib/fix-my-cad/marks';
import { cn } from '@/lib/utils';
import type { SurfaceTool } from './MarkSurface';

export interface MarkToolsProps {
  phone: boolean;
  /** False while the piece turns or loads: everything but Close is greyed. */
  enabled: boolean;
  /** Said beside greyed tools, e.g. "Stop to draw". */
  hint?: string;
  /** A picture is being drawn on: Close puts it away. */
  drawing: boolean;
  tool: SurfaceTool;
  onTool: (tool: SurfaceTool) => void;
  colour: string;
  onColour: (colour: string) => void;
  thick: boolean;
  onThick: (thick: boolean) => void;
  onUndo: () => void;
  canUndo: boolean;
  more: boolean;
  onMore: (more: boolean) => void;
  /** Clears the unsaved marks and turns back to the 3D piece. */
  onClose: () => void;
}

/** Phone: the tools' own strip above the piece. 56 px buttons + 2 x 8 px padding + 1 px border. */
const PHONE_STRIP = 'relative z-20 flex h-[73px] shrink-0 border-b border-border bg-background p-2';

const BASIC = [
  { id: 'circle', label: 'Circle', Icon: Circle },
  { id: 'arrow', label: 'Arrow', Icon: ArrowUpRight },
  { id: 'point', label: 'Point', Icon: MapPin },
  { id: 'text', label: 'Text', Icon: Type },
] as const;
const EXTRA = [
  { id: 'pen', label: 'Pen', Icon: Pencil },
  { id: 'eraser', label: 'Eraser', Icon: Eraser },
] as const;

export function MarkTools({
  phone, enabled, hint, drawing, tool, onTool, colour, onColour, thick, onThick, onUndo, canUndo, more, onMore, onClose,
}: MarkToolsProps) {
  const off = !enabled;
  const button = (active = false) => cn(
    'flex h-14 min-w-11 flex-col items-center justify-center gap-1 border-2 bg-card text-xs font-semibold text-foreground disabled:opacity-40',
    phone ? 'flex-1' : 'w-16',
    active ? 'border-foreground bg-foreground text-background' : 'border-border',
  );
  const group = cn('flex gap-2', phone ? 'flex-row' : 'flex-col');

  const toolButton = ({ id, label, Icon }: (typeof BASIC | typeof EXTRA)[number]) => (
    <button key={id} type="button" disabled={off} aria-pressed={tool === id} onClick={() => onTool(id)} className={button(tool === id)}>
      <Icon className="h-5 w-5" />
      {label}
    </button>
  );

  // Phone, while the piece turns: no tools, just the hint, in the same strip (same height, so the piece never resizes).
  if (phone && off) {
    return (
      <div role="toolbar" aria-label="Drawing tools" aria-disabled className={cn(PHONE_STRIP, 'items-center justify-center')}>
        {hint && <p className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{hint}</p>}
      </div>
    );
  }

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      aria-disabled={off || undefined}
      title={off ? hint : undefined}
      className={phone
        ? cn(PHONE_STRIP, 'flex-col justify-center')
        : 'absolute left-3 top-1/2 z-20 flex -translate-y-1/2 items-center gap-2'}
    >
      {!phone && off && hint && (
        <p className="absolute -top-6 left-0 whitespace-nowrap bg-background/80 px-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          {hint}
        </p>
      )}
      <div className={group}>
        {BASIC.map(toolButton)}
        <button type="button" onClick={onUndo} disabled={!canUndo} className={button()}>
          <Undo2 className="h-5 w-5" />
          Undo
        </button>
        <button type="button" disabled={off} aria-expanded={more} onClick={() => onMore(!more)} className={button(more)}>
          <MoreHorizontal className="h-5 w-5" />
          More
        </button>
        <button type="button" onClick={onClose} disabled={!drawing} aria-label="Close drawing tools" title="Clear the marks and turn the piece" className={button()}>
          <X className="h-5 w-5" />
          Close
        </button>
      </div>
      {more && (
        // On a phone it opens under the tools, over the piece, so the piece does not change size under the marks.
        <div className={cn('flex gap-2', phone ? 'absolute inset-x-0 top-full flex-col border-b border-border bg-background p-2' : 'items-center')}>
          <div className={group}>
            {EXTRA.map(toolButton)}
            <button type="button" disabled={off} aria-pressed={thick} onClick={() => onThick(!thick)} className={button(thick)}>
              <Minus className="h-5 w-5" strokeWidth={5} />
              Thick
            </button>
          </div>
          <div className={cn(group, 'justify-center')}>
            {MARK_COLOURS.map((c) => (
              <button
                key={c.value}
                type="button"
                disabled={off}
                aria-label={c.name}
                title={c.name}
                aria-pressed={colour === c.value}
                onClick={() => onColour(c.value)}
                className={cn('flex h-11 w-11 items-center justify-center border bg-card', colour === c.value ? 'border-primary' : 'border-border')}
              >
                <span className="h-6 w-6 rounded-full border border-black/40" style={{ background: c.value }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
