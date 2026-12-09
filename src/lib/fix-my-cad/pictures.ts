/**
 * Makes pictures small enough to keep on the device: added files, and a marked
 * view with its marks drawn in.
 */
import { isLikelyImageFile, normalizeImageFile } from '@/lib/image-normalize';
import { markShape, type Mark } from './marks';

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

function drawScaled(image: HTMLImageElement) {
  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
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

/** The picture with its marks drawn on; null if the browser will not let it be read. */
export async function composePicture(src: string, marks: Mark[]): Promise<string | null> {
  try {
    const { canvas, ctx } = drawScaled(await loadImage(src));
    const size = { w: canvas.width, h: canvas.height };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const mark of marks) {
      const shape = markShape(mark, size);
      ctx.strokeStyle = ctx.fillStyle = mark.colour;
      ctx.lineWidth = shape.stroke;
      if (shape.path) ctx.stroke(new Path2D(shape.path));
      if (shape.label) {
        ctx.font = `bold ${shape.label.size}px sans-serif`;
        ctx.fillText(shape.label.text, shape.label.x, shape.label.y);
      }
    }
    return canvas.toDataURL('image/jpeg', QUALITY);
  } catch {
    return null;
  }
}
