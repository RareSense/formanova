import { describe, expect, it } from 'vitest';
import { readDimensions } from './dimensions';

describe('readDimensions: sizes already written in their words', () => {
  it.each([
    ['A pear ring in US 7 with a halo', 'US 7'],
    ['ring size 8, yellow gold', 'ring size 8'],
    ['Size 6.5 please', 'Size 6.5'],
    ['make it EU 50', 'EU 50'],
    ['UK N 1/2 signet', 'UK N 1/2'],
    ['US size 11.5 band', 'US size 11.5'],
    ['size US 9', 'size US 9'],
    ['a 2mm wide band', '2mm wide'],
    ['band width 3 mm and 1.6 mm thick', 'band width 3 mm, 1.6 mm thick'],
    ['18 inch chain with a pendant', '18 inch chain'],
    ['chain length 45 cm', 'chain length 45 cm'],
    ['pendant 20 x 15 mm', '20 x 15 mm'],
    ['16-18" necklace', '16-18" necklace'],
    ['a 7 inch bracelet', '7 inch bracelet'],
    ['stud 8mm diameter', '8mm diameter'],
  ])('%s -> %s', (words, found) => {
    expect(readDimensions(words)).toBe(found);
  });

  it.each([
    ['A pear ring with a halo'],
    ['2ct oval center, 5 g in 14K'],
    ['give us 7 options'],
    ['size a bit bigger'],
    ['made in 2024 for 3 people'],
    [''],
  ])('nothing in %j', (words) => {
    expect(readDimensions(words)).toBe('');
  });

  it('keeps each size once, in the order they wrote them', () => {
    expect(readDimensions('US 7 ring, 2 mm wide; again US 7 and 2 mm wide')).toBe('US 7, 2 mm wide');
  });

  it('never returns a very long line', () => {
    const many = Array.from({ length: 40 }, (_, i) => `${i + 1} mm`).join(' and ');
    expect(readDimensions(many).length).toBeLessThanOrEqual(120);
  });
});
