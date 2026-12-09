/**
 * Phone grey bars: a held 3D view fills the stage like the live view, and a mark
 * put at a screen point lands on the same spot of the saved, composed picture.
 */
import { describe, expect, it } from 'vitest';
import { coverRect, markShape, toPicturePoint, type Mark, type Size } from './marks';
import { composedSize } from './pictures';

const point = (x: number, y: number): Mark => ({ id: 'm', tool: 'point', colour: '#22c55e', thick: false, points: [{ x, y }] });

/** Where a picture point is drawn on screen when the picture covers the stage. */
const onScreen = (p: { x: number; y: number }, stage: DOMRectLike, picture: Size) => {
  const r = coverRect({ w: stage.width, h: stage.height }, picture);
  return { x: stage.left + r.x + p.x * r.w, y: stage.top + r.y + p.y * r.h };
};
interface DOMRectLike { left: number; top: number; width: number; height: number }

// The stage between the top of the screen and the toolbar / call bar, and the
// canvas buffer the snapshot is read from (CSS size times the device pixel ratio).
const SCREENS = {
  desktop: { stage: { left: 0, top: 0, width: 1366, height: 640 }, dpr: 1 },
  phone: { stage: { left: 0, top: 0, width: 390, height: 556 }, dpr: 3 },
};

describe('a held 3D view fills the stage', () => {
  it('is the live view exactly: no bars on any side', () => {
    for (const { stage, dpr } of Object.values(SCREENS)) {
      const shot = { w: stage.width * dpr, h: stage.height * dpr };
      expect(coverRect({ w: stage.width, h: stage.height }, shot)).toEqual({ x: 0, y: 0, w: stage.width, h: stage.height });
    }
  });

  it('never leaves bars even when the stage changed size after the snapshot', () => {
    const r = coverRect({ w: 390, h: 480 }, { w: 1170, h: 1668 });
    expect(r.x).toBeLessThanOrEqual(0);
    expect(r.y).toBeLessThanOrEqual(0);
    expect(r.x + r.w).toBeGreaterThanOrEqual(390);
    expect(r.y + r.h).toBeGreaterThanOrEqual(480);
  });

  for (const [name, { stage, dpr }] of Object.entries(SCREENS)) {
    it(`puts a mark at the tapped point in the saved picture (${name})`, () => {
      const shot = { w: stage.width * dpr, h: stage.height * dpr };
      const saved = composedSize(shot);
      for (const [cx, cy] of [[37, 81], [stage.width / 2, stage.height / 2], [stage.width - 12, stage.height - 30]]) {
        const p = toPicturePoint(cx, cy, stage, shot, 'cover');
        const centre = markShape(point(p.x, p.y), saved).path.match(/^M (\S+) (\S+)/)!.slice(1).map(Number);
        const ring = markShape(point(p.x, p.y), saved).stroke;
        expect(ring).toBeGreaterThan(0);
        // The ring path starts one radius left of the centre.
        const radius = Math.max(saved.w, saved.h) / 100 * 2.2;
        expect((centre[0] + radius) / saved.w).toBeCloseTo((cx - stage.left) / stage.width, 3);
        expect(centre[1] / saved.h).toBeCloseTo((cy - stage.top) / stage.height, 3);
      }
    });
  }

  it('maps a tap back under the finger when the stage is cropped (cover)', () => {
    const stage = { left: 0, top: 50, width: 390, height: 480 };
    const shot = { w: 1170, h: 1668 };
    const p = toPicturePoint(100, 300, stage, shot, 'cover');
    const back = onScreen(p, stage, shot);
    expect(back.x).toBeCloseTo(100, 6);
    expect(back.y).toBeCloseTo(300, 6);
  });

  it('keeps a photo whole (contain) as before', () => {
    expect(toPicturePoint(210, 220, { left: 10, top: 20, width: 400, height: 400 }, { w: 200, h: 100 })).toEqual({ x: 0.5, y: 0.5 });
  });
});
