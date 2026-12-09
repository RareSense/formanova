/**
 * Circle, Arrow, Point, Undo and Close. Everything else stays behind "More".
 * Always on screen (its place never changes, so the piece above keeps its size):
 * greyed while the piece turns, usable once it has stopped. Picking a tool draws
 * on the view the screen already holds; there is no step before it.
 */
import { ArrowUpRight, Circle, Eraser, MapPin, Minus, MoreHorizontal, Pencil, Type, Undo2, X } from 'lucide-react';
import { MARK_COLOURS } from '@/lib/fix-my-cad/marks';
import { cn } from '@/lib/utils';
import type { SurfaceTool } from './MarkSurface';

export interface MarkToolsProps {
  phone: boolean;
  /** False while the piece turns or loads: everything but Close is greyed. */
  enabled: boolean;
  /** Said beside greyed tools, e.g. "Stop turning to draw". */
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

const BASIC = [
  { id: 'circle', label: 'Circle', Icon: Circle },
  { id: 'arrow', label: 'Arrow', Icon: ArrowUpRight },
  { id: 'point', label: 'Point', Icon: MapPin },
] as const;
const EXTRA = [
  { id: 'pen', label: 'Pen', Icon: Pencil },
  { id: 'text', label: 'Text', Icon: Type },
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

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      aria-disabled={off || undefined}
      title={off ? hint : undefined}
      className={phone
        ? 'relative flex shrink-0 flex-col gap-1 border-t border-border bg-background p-2'
        : 'absolute left-3 top-1/2 z-20 flex -translate-y-1/2 items-center gap-2'}
    >
      {/* On a phone the line keeps its place when hidden: the piece above must not change size (it would count as moving). */}
      {(phone || (off && hint)) && (
        <p
          aria-hidden={!off || undefined}
          className={cn(
            'font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground',
            phone ? 'text-center' : 'absolute -top-6 left-0 whitespace-nowrap bg-background/80 px-1',
            !off && 'invisible',
          )}
        >
          {hint || '\u00a0'}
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
        // On a phone it opens over the piece, so the piece does not change size under the marks.
        <div className={cn('flex gap-2', phone ? 'absolute inset-x-0 bottom-full flex-col border-t border-border bg-background p-2' : 'items-center')}>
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
