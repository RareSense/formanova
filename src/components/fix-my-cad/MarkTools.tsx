/** Circle, Arrow, Point, Undo and Close. Everything else stays behind "More". */
import { ArrowUpRight, Circle, Eraser, MapPin, Minus, MoreHorizontal, Pencil, Type, Undo2, X } from 'lucide-react';
import { MARK_COLOURS } from '@/lib/fix-my-cad/marks';
import { cn } from '@/lib/utils';
import type { SurfaceTool } from './MarkSurface';

export interface MarkToolsProps {
  phone: boolean;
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
  /** Puts the tools away and turns back to the 3D piece. */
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

export function MarkTools({ phone, tool, onTool, colour, onColour, thick, onThick, onUndo, canUndo, more, onMore, onClose }: MarkToolsProps) {
  const button = (active = false) => cn(
    'flex h-14 min-w-11 flex-col items-center justify-center gap-1 border-2 bg-card text-xs font-semibold text-foreground disabled:opacity-40',
    phone ? 'flex-1' : 'w-16',
    active ? 'border-foreground bg-foreground text-background' : 'border-border',
  );
  const group = cn('flex gap-2', phone ? 'flex-row' : 'flex-col');

  const toolButton = ({ id, label, Icon }: (typeof BASIC | typeof EXTRA)[number]) => (
    <button key={id} type="button" aria-pressed={tool === id} onClick={() => onTool(id)} className={button(tool === id)}>
      <Icon className="h-5 w-5" />
      {label}
    </button>
  );

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      className={phone
        ? 'flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-background p-2'
        : 'absolute left-3 top-1/2 z-20 flex -translate-y-1/2 items-center gap-2'}
    >
      <div className={group}>
        {BASIC.map(toolButton)}
        <button type="button" onClick={onUndo} disabled={!canUndo} className={button()}>
          <Undo2 className="h-5 w-5" />
          Undo
        </button>
        <button type="button" aria-expanded={more} onClick={() => onMore(!more)} className={button(more)}>
          <MoreHorizontal className="h-5 w-5" />
          More
        </button>
        <button type="button" onClick={onClose} aria-label="Close drawing tools" title="Close drawing tools" className={button()}>
          <X className="h-5 w-5" />
          Close
        </button>
      </div>
      {more && (
        <div className={cn('flex gap-2', phone ? 'flex-col' : 'items-center')}>
          <div className={group}>
            {EXTRA.map(toolButton)}
            <button type="button" aria-pressed={thick} onClick={() => onThick(!thick)} className={button(thick)}>
              <Minus className="h-5 w-5" strokeWidth={5} />
              Thick
            </button>
          </div>
          <div className={cn(group, 'justify-center')}>
            {MARK_COLOURS.map((c) => (
              <button
                key={c.value}
                type="button"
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
