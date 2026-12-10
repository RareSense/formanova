/**
 * Marks drawn on a picture (a frozen 3D view, an original photo or an added
 * picture). Points are fractions of the picture (0..1), so they stay on the
 * same spot at any screen size.
 */
export type MarkTool = 'circle' | 'arrow' | 'point' | 'pen' | 'text';
export interface Point { x: number; y: number }
export interface Mark {
  id: string;
  tool: MarkTool;
  colour: string;
  thick: boolean;
  /** circle/arrow: start and end; point/text: one; pen: the stroke. */
  points: Point[];
  text?: string;
}
export interface Size { w: number; h: number }
interface Box { left: number; top: number; width: number; height: number }

/** First is the default. */
export const MARK_COLOURS = [
  { name: 'Green', value: '#22c55e' },
  { name: 'Red', value: '#ef4444' },
  { name: 'Blue', value: '#3b82f6' },
  { name: 'Yellow', value: '#facc15' },
  { name: 'White', value: '#ffffff' },
] as const;

/** Smallest drag that counts as a circle, arrow or pen line. */
const MIN_DRAG = 0.02;
const HIT = 0.04;

export function containRect(box: Size, picture: Size) {
  const scale = Math.min(box.w / picture.w, box.h / picture.h);
  const w = picture.w * scale;
  const h = picture.h * scale;
  return { x: (box.w - w) / 2, y: (box.h - h) / 2, w, h };
}

/** Fills the box like the live 3D view does (a held view): no bars, the overflow is cropped evenly. */
export function coverRect(box: Size, picture: Size) {
  const scale = Math.max(box.w / picture.w, box.h / picture.h);
  const w = picture.w * scale;
  const h = picture.h * scale;
  return { x: (box.w - w) / 2, y: (box.h - h) / 2, w, h };
}

/** 'contain' keeps a photo whole; 'cover' fills the stage with a held 3D view. */
export type Fit = 'contain' | 'cover';

const clamp = (n: number) => Math.min(1, Math.max(0, n));

export function toPicturePoint(clientX: number, clientY: number, box: Box, picture: Size, fit: Fit = 'contain'): Point {
  const r = (fit === 'cover' ? coverRect : containRect)({ w: box.width, h: box.height }, picture);
  if (!r.w || !r.h) return { x: 0, y: 0 };
  return { x: clamp((clientX - box.left - r.x) / r.w), y: clamp((clientY - box.top - r.y) / r.h) };
}

export function isRealMark(mark: Mark): boolean {
  if (mark.tool === 'point') return true;
  if (mark.tool === 'text') return Boolean(mark.text?.trim());
  const [first] = mark.points;
  return mark.points.some((p) => Math.hypot(p.x - first.x, p.y - first.y) >= MIN_DRAG);
}

function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = dx || dy ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Whether the eraser tap at `p` lands on this mark. */
export function markHit(mark: Mark, p: Point): boolean {
  const [a, b = a] = mark.points;
  if (mark.tool === 'point') return Math.hypot(p.x - a.x, p.y - a.y) <= HIT * 1.5;
  if (mark.tool === 'text') return p.x >= a.x - HIT && p.x <= a.x + 0.3 && Math.abs(p.y - a.y) <= HIT * 1.5;
  if (mark.tool === 'circle') {
    // Anywhere on or inside the oval: a person erasing taps "the circle".
    const rx = Math.abs(b.x - a.x) / 2 + HIT;
    const ry = Math.abs(b.y - a.y) / 2 + HIT;
    return ((p.x - (a.x + b.x) / 2) / rx) ** 2 + ((p.y - (a.y + b.y) / 2) / ry) ** 2 <= 1;
  }
  return mark.points.slice(1).some((point, i) => toSegment(p, mark.points[i], point) <= HIT);
}

export interface MarkShape {
  /** SVG path in picture pixels; also drawn on the saved snapshot with Path2D. */
  path: string;
  fill: boolean;
  label?: { x: number; y: number; text: string; size: number };
  badge: { x: number; y: number };
  stroke: number;
}

export function markShape(mark: Mark, picture: Size): MarkShape {
  const unit = Math.max(picture.w, picture.h) / 100;
  const stroke = unit * (mark.thick ? 1.2 : 0.6);
  const px = mark.points.map((p) => ({ x: p.x * picture.w, y: p.y * picture.h }));
  const [a, b = a] = px;
  const ring = (cx: number, cy: number, rx: number, ry: number) =>
    `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
  const base = { fill: false, stroke, badge: { x: a.x, y: a.y } };

  if (mark.tool === 'circle') {
    const cx = (a.x + b.x) / 2;
    const rx = Math.abs(b.x - a.x) / 2;
    const ry = Math.abs(b.y - a.y) / 2;
    const cy = (a.y + b.y) / 2;
    return { ...base, path: ring(cx, cy, rx, ry), badge: { x: cx, y: cy - ry } };
  }
  if (mark.tool === 'arrow') {
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const head = [-0.5, 0.5]
      .map((d) => `M ${b.x} ${b.y} L ${b.x - unit * 3 * Math.cos(angle + d)} ${b.y - unit * 3 * Math.sin(angle + d)}`)
      .join(' ');
    return { ...base, path: `M ${a.x} ${a.y} L ${b.x} ${b.y} ${head}` };
  }
  if (mark.tool === 'point') {
    return { ...base, path: ring(a.x, a.y, unit * 2.2, unit * 2.2), badge: { x: a.x + unit * 3, y: a.y - unit * 3 } };
  }
  if (mark.tool === 'text') {
    return { ...base, path: '', label: { x: a.x, y: a.y, text: mark.text ?? '', size: unit * (mark.thick ? 5 : 3.6) } };
  }
  return { ...base, path: px.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ') };
}
