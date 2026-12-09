/**
 * Reads the customer's improvement request out of a run's input payload, for the
 * admin card. Display only: the walker still shows every raw value. Anything that
 * is not the expected shape is skipped, never guessed.
 */
export interface FixPicture { url: string }
export interface FixRequestChange { n: number; text: string; source: 'view' | 'photo' | 'words'; marked: FixPicture | null }
export interface FixRequestImage { n: number; comment: string; picture: FixPicture | null }
export interface FixRequestView {
  changes: FixRequestChange[];
  images: FixRequestImage[];
  /** Field, what the customer first asked for (null when not on record), what they changed it to. */
  edits: { field: string; original: string | null; edited: string }[];
  notes: string;
  callSessionId: string | null;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const picture = (value: unknown): FixPicture | null => {
  const uri = text(record(value)?.uri);
  return uri ? { url: uri } : null;
};

const FIELDS: [string, string, string[]][] = [
  ['words', 'Words', ['user_description', 'prompt']],
  ['size', 'Size', []],
  ['metal', 'Metal', []],
  ['weight', 'Weight', []],
];

export function readFixRequest(inputPayload: unknown): FixRequestView | null {
  const top = record(inputPayload);
  const payload = record(top?.payload) ?? top;
  const request = record(payload?.fix_request);
  if (!request) return null;

  const changes = (Array.isArray(request.changes) ? request.changes : []).flatMap((raw, i) => {
    const change = record(raw);
    if (!change || !text(change.text)) return [];
    const source = change.source === 'view' || change.source === 'photo' ? change.source : 'words';
    return [{ n: i + 1, text: text(change.text), source, marked: picture(change.marked_picture) } as FixRequestChange];
  });
  const images = (Array.isArray(request.images) ? request.images : []).flatMap((raw, i) => {
    const image = record(raw);
    return image ? [{ n: i + 1, comment: text(image.comment), picture: picture(image.picture) }] : [];
  });
  const edited = record(request.edited_request) ?? {};
  const edits = FIELDS.flatMap(([key, field, originals]) => {
    const value = text(edited[key]);
    if (!value) return [];
    const original = originals.map((k) => text(payload?.[k])).find(Boolean) || null;
    return [{ field, original, edited: value }];
  });
  return { changes, images, edits, notes: text(request.notes), callSessionId: text(request.call_session_id) || null };
}
