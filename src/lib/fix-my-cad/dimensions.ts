/**
 * The sizes a customer already wrote in their request words (owner 2026-12-10:
 * the form has no size field, "they can add anything u can put in dimension/
 * prompt"). Read by fixed patterns only, never guessed: a ring size with its
 * system ("US 7", "size 8", "EU 50", "UK N 1/2") and lengths with a unit
 * ("2mm wide", "18 inch chain", "20 x 15 mm", "chain length 45 cm"). Each piece
 * is kept as they wrote it, once, in their order. Nothing found = "".
 */

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const RING = String.raw`\d{1,2}(?:[.,]\d{1,2})?(?:\s+1\/2)?`;
const UK_LETTER = String.raw`[A-Z](?:\s?1\/2)?(?![A-Za-z])`;

const PATTERNS: RegExp[] = [
  // "ring size 8", "Size 6.5", "size US 9"
  new RegExp(String.raw`\b(?:[Rr]ing\s+)?(?:[Ss]ize|SIZE)\s*:?\s*(?:(?:US|UK|EU)\s+)?${RING}(?![\d.,]*\s*(?:mm|cm|inch|"))(?!\d)`, 'g'),
  // "US 7", "US size 11.5", "EU 50" (upper case only: "give us 7" is not a size)
  new RegExp(String.raw`\b(?:US|EU)\s+(?:[Ss]ize\s+)?${RING}(?!\d)`, 'g'),
  new RegExp(String.raw`\bUK\s+(?:[Ss]ize\s+)?(?:${RING}(?!\d)|${UK_LETTER})`, 'g'),
  // Lengths with a unit, an optional label before and one word after.
  new RegExp(
    String.raw`(?:\b(?:(?:chain|band|shank|bail|stone|hoop)\s+)?(?:width|thickness|length|diameter|height|depth)\s*(?:of\s+|:\s*|=\s*)?)?`
    + String.raw`\b${NUM}(?:\s*(?:-|–|to)\s*${NUM})?(?:\s*(?:x|×|by)\s*${NUM}){0,2}\s*(?:mm|cm|inch(?:es)?|"|″)`
    + String.raw`(?:\s+(?:wide|thick|long|tall|high|deep|diameter|width|thickness|length|chain|necklace|bracelet|band|choker|anklet|drop|hoops?|studs?)\b)?`,
    'gi',
  ),
];

const MAX = 120;

export function readDimensions(words: string | null | undefined): string {
  const text = words ?? '';
  const found: { start: number; end: number; text: string }[] = [];
  for (const pattern of PATTERNS) {
    for (const m of text.matchAll(pattern)) {
      const start = m.index ?? 0;
      found.push({ start, end: start + m[0].length, text: m[0].replace(/\s+/g, ' ').trim() });
    }
  }
  // Earliest first; at the same start the longest; anything inside a kept one is dropped.
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: string[] = [];
  const seen = new Set<string>();
  let reach = -1;
  for (const hit of found) {
    if (hit.start < reach) continue;
    reach = hit.end;
    const key = hit.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if ([...kept, hit.text].join(', ').length > MAX) break;
    kept.push(hit.text);
  }
  return kept.join(', ');
}
