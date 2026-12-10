import { describe, expect, it } from 'vitest';
import { containRect, isRealMark, markHit, toPicturePoint, type Mark } from './marks';

const mark = (tool: Mark['tool'], points: [number, number][]): Mark =>
  ({ id: 'm', tool, colour: '#22c55e', thick: false, points: points.map(([x, y]) => ({ x, y })) });

describe('fix-my-cad marks', () => {
  it('fits a picture inside the box, centred', () => {
    expect(containRect({ w: 400, h: 400 }, { w: 200, h: 100 })).toEqual({ x: 0, y: 100, w: 400, h: 200 });
  });

  it('turns a screen point into picture fractions, clamped to the picture', () => {
    const box = { left: 10, top: 20, width: 400, height: 400 };
    const picture = { w: 200, h: 100 };
    expect(toPicturePoint(210, 220, box, picture)).toEqual({ x: 0.5, y: 0.5 });
    expect(toPicturePoint(0, 0, box, picture)).toEqual({ x: 0, y: 0 });
  });

  it('ignores an accidental tap with circle, arrow or pen but keeps a point or note', () => {
    expect(isRealMark(mark('circle', [[0.5, 0.5], [0.501, 0.501]]))).toBe(false);
    expect(isRealMark(mark('arrow', [[0.1, 0.1], [0.4, 0.4]]))).toBe(true);
    expect(isRealMark(mark('point', [[0.5, 0.5]]))).toBe(true);
    expect(isRealMark({ ...mark('text', [[0.5, 0.5]]), text: ' ' })).toBe(false);
  });

  it('lets the eraser pick the mark under the finger', () => {
    const circle = mark('circle', [[0.2, 0.2], [0.6, 0.6]]);
    expect(markHit(circle, { x: 0.2, y: 0.4 })).toBe(true);
    expect(markHit(circle, { x: 0.9, y: 0.9 })).toBe(false);
    expect(markHit(mark('arrow', [[0, 0], [1, 1]]), { x: 0.5, y: 0.5 })).toBe(true);
  });
});
