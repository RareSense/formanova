/**
 * Makes pictures small enough to keep on the device: added files, and a marked
 * view with its marks drawn in.
 */
import { isLikelyImageFile, normalizeImageFile } from '@/lib/image-normalize';
import { markShape, type Mark, type Size } from './marks';

const MAX_SIDE = 1000;
const QUALITY = 0.75;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

/** The size a picture is kept at: the same shape, at most MAX_SIDE on its long side. */
export function composedSize(picture: Size): Size {
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.w, picture.h));
  return { w: Math.max(1, Math.round(picture.w * scale)), h: Math.max(1, Math.round(picture.h * scale)) };
}

function drawScaled(image: HTMLImageElement) {
  const size = composedSize({ w: image.naturalWidth, h: image.naturalHeight });
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

/** A picked, photographed or pasted file as a small JPEG; null if it is not a usable image. */
export async function fileToPicture(file: File): Promise<string | null> {
  if (!isLikelyImageFile(file)) return null;
  let url: string | null = null;
  try {
    url = URL.createObjectURL(await normalizeImageFile(file));
    return drawScaled(await loadImage(url)).canvas.toDataURL('image/jpeg', QUALITY);
  } catch {
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

function drawNumber(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, n: number, colour: string, unit: number) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(at.x, at.y, unit * 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#000';
  ctx.font = `bold ${unit * 2.4}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), at.x, at.y);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

/** The picture with its marks drawn on; null if the browser will not let it be read. */
export async function composePicture(src: string, marks: Mark[]): Promise<string | null> {
  try {
    const { canvas, ctx } = drawScaled(await loadImage(src));
    const size = { w: canvas.width, h: canvas.height };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    marks.forEach((mark, index) => {
      const shape = markShape(mark, size);
      ctx.strokeStyle = ctx.fillStyle = mark.colour;
      ctx.lineWidth = shape.stroke;
      if (shape.path) ctx.stroke(new Path2D(shape.path));
      if (shape.label) {
        ctx.font = `bold ${shape.label.size}px sans-serif`;
        ctx.fillText(shape.label.text, shape.label.x, shape.label.y);
      }
      // Numbered like on screen, so "the second one" means the same thing to everyone.
      if (marks.length > 1) drawNumber(ctx, shape.badge, index + 1, mark.colour, Math.max(size.w, size.h) / 100);
    });
    return canvas.toDataURL('image/jpeg', QUALITY);
  } catch {
    return null;
  }
}
