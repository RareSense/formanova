/**
 * A still picture the user draws on: the held 3D view, their photo, or one they
 * added. It takes all touches (no scrolling or turning while drawing).
 * The held view fills the stage exactly like the live piece ('cover': no bars on
 * a phone); a photo is shown whole ('contain').
 */
import { useRef, useState } from 'react';
import { useAuthenticatedImageState } from '@/hooks/useAuthenticatedImage';
import { newId } from '@/lib/fix-my-cad/id';
import {
  isRealMark, markHit, markShape, toPicturePoint, type Fit, type Mark, type MarkTool, type Size,
} from '@/lib/fix-my-cad/marks';

export type SurfaceTool = MarkTool | 'eraser';

export interface MarkSurfaceProps {
  url: string;
  /** Known for a 3D still; a photo reports its own on load. */
  size?: Size;
  /** 'cover' for the held 3D view, 'contain' (default) for a photo. */
  fit?: Fit;
  marks: Mark[];
  tool: SurfaceTool;
  colour: string;
  thick: boolean;
  onAdd: (mark: Mark) => void;
  onErase: (id: string) => void;
  /** The loaded picture, for drawing the marks into the saved copy. */
  onSource: (src: string) => void;
}

export function MarkSurface({ url, size: known, fit = 'contain', marks, tool, colour, thick, onAdd, onErase, onSource }: MarkSurfaceProps) {
  const { src, failed } = useAuthenticatedImageState(url);
  const [loaded, setLoaded] = useState<Size | null>(null);
  const [drawing, setDrawing] = useState<Mark | null>(null);
  const [noteAt, setNoteAt] = useState<Mark | null>(null);
  const [note, setNote] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const size = known ?? loaded ?? { w: 1000, h: 1000 };

  const at = (e: React.PointerEvent) => toPicturePoint(e.clientX, e.clientY, box.current!.getBoundingClientRect(), size, fit);
  const fresh = (point: { x: number; y: number }, markTool: MarkTool): Mark =>
    ({ id: newId(), tool: markTool, colour, thick, points: [point] });

  const down = (e: React.PointerEvent) => {
    const point = at(e);
    if (tool === 'eraser') {
      const hit = [...marks].reverse().find((mark) => markHit(mark, point));
      if (hit) onErase(hit.id);
      return;
    }
    if (tool === 'text') {
      // Without this the press moves focus away from the note box it opens.
      e.preventDefault();
      setNoteAt(fresh(point, 'text'));
      setNote('');
      return;
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrawing(fresh(point, tool));
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing || drawing.tool === 'point') return;
    const point = at(e);
    setDrawing({ ...drawing, points: drawing.tool === 'pen' ? [...drawing.points, point] : [drawing.points[0], point] });
  };
  const up = () => {
    if (drawing && isRealMark(drawing)) onAdd(drawing);
    setDrawing(null);
  };
  const saveNote = (e: React.FormEvent) => {
    e.preventDefault();
    const mark = noteAt && { ...noteAt, text: note.trim() };
    if (mark && isRealMark(mark)) onAdd(mark);
    setNoteAt(null);
  };

  const shown = drawing ? [...marks, drawing] : marks;
  const unit = Math.max(size.w, size.h) / 100;

  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <div
        ref={box}
        data-testid="mark-surface"
        className="absolute inset-0 touch-none select-none"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => setDrawing(null)}
      >
        {src && (
          <img
            src={src}
            alt="The picture you are marking"
            draggable={false}
            data-fit={fit}
            className={`absolute inset-0 h-full w-full ${fit === 'cover' ? 'object-cover' : 'object-contain'}`}
            onLoad={(e) => {
              setLoaded({ w: e.currentTarget.naturalWidth || 1000, h: e.currentTarget.naturalHeight || 1000 });
              onSource(src);
            }}
          />
        )}
        <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio={fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'}>
          {shown.map((mark, index) => {
            const shape = markShape(mark, size);
            return (
              <g key={mark.id} data-mark={mark.tool}>
                {shape.path && (
                  <path d={shape.path} fill="none" stroke={mark.colour} strokeWidth={shape.stroke} strokeLinecap="round" strokeLinejoin="round" />
                )}
                {shape.label && (
                  <text x={shape.label.x} y={shape.label.y} fill={mark.colour} fontSize={shape.label.size} fontWeight="bold">
                    {shape.label.text}
                  </text>
                )}
                {shown.length > 1 && (
                  <g>
                    <circle cx={shape.badge.x} cy={shape.badge.y} r={unit * 1.8} fill={mark.colour} />
                    <text x={shape.badge.x} y={shape.badge.y} fill="#000" fontSize={unit * 2.4} fontWeight="bold" textAnchor="middle" dominantBaseline="central">
                      {index + 1}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      {failed && <p className="absolute inset-x-0 top-4 px-4 text-center text-sm text-white">This picture could not be loaded.</p>}
      {noteAt && (
        <form onSubmit={saveNote} className="absolute inset-x-3 top-3 mx-auto flex max-w-md gap-2 border border-border bg-card p-2">
          <input
            autoFocus
            aria-label="Text on the picture"
            placeholder="Write a short note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={60}
            className="h-11 min-w-0 flex-1 border border-input bg-background px-3 text-base text-foreground"
          />
          <button type="submit" className="h-11 min-w-11 bg-primary px-4 text-sm font-semibold text-primary-foreground">Put it</button>
        </form>
      )}
    </div>
  );
}
