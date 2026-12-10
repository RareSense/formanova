/**
 * The facts the Improve My CAD call is given (the `fix_context` the Ruby service
 * renders). A value that was not stored is sent as unknown: nothing is
 * inferred, and no delivered size or dimension is ever sent.
 */
import type { CadRingVersion } from '@/lib/cad-versions-api';
import type { RequestFacts } from './facts';
import { METAL_OPTIONS, PIECE_OPTIONS } from './request-edit';
import type { AddedPicture, FixChange } from './storage';

export type FactSource = 'requested' | 'from_3d_file' | 'calculated' | 'customer_edit';
export interface Fact { status: 'known' | 'unknown'; value?: string; source?: FactSource }

export interface FixCallContext {
  piece_type: Fact;
  name: Fact;
  version: Fact;
  customer_words: Fact;
  requested_metal: Fact;
  requested_weight: Fact;
  calculated_weight: Fact;
  note_from_team: Fact;
  price_credits: Fact;
  credits_available: Fact;
  spec_sheet: boolean | null;
  files_available: string[] | null;
  can_send: boolean;
  cannot_send_reason: string;
  images: { label: string; comment: string }[];
  edits: Record<string, string>;
  changes: string[];
  /** The only metals Ruby may propose (propose_request_edit): the site's metal list. */
  metal_options: string[];
  /** The only piece types Ruby may propose: the site's jewelry types. */
  piece_options: string[];
}

export interface CallContextInput {
  facts: RequestFacts;
  edits: Partial<RequestFacts>;
  version: Partial<CadRingVersion>;
  versionName: string;
  photos: string[];
  pictures: AddedPicture[];
  changes: FixChange[];
  priceCredits: number | null;
  creditsAvailable: number | null;
  /** Whether this screen can really send, and whether it already did. Absent = cannot send. */
  send?: { available: boolean; sent: boolean };
}

const fact = (value: unknown, source: FactSource): Fact => {
  const text = value === null || value === undefined ? '' : String(value).trim();
  return text ? { status: 'known', value: text.slice(0, 2000), source } : { status: 'unknown' };
};

export const photoLabel = (index: number) => `your photo ${index + 1}`;
export const addedLabel = (index: number) => `added photo ${index + 1}`;

export function buildCallContext(input: CallContextInput): FixCallContext {
  const { facts, version } = input;
  const downloads = version.downloads?.map((d) => d.kind) ?? null;
  return {
    piece_type: fact(facts.pieceType.toLowerCase(), 'requested'),
    name: fact(version.name, 'from_3d_file'),
    version: fact(input.versionName, 'from_3d_file'),
    customer_words: fact(facts.words, 'requested'),
    requested_metal: fact(facts.metal, 'requested'),
    requested_weight: fact(facts.weightAsked, 'requested'),
    calculated_weight: fact(facts.weightMade && `${facts.weightMade} (${facts.metal})`, 'calculated'),
    note_from_team: fact(version.user_note, 'from_3d_file'),
    price_credits: fact(input.priceCredits, 'from_3d_file'),
    credits_available: fact(input.creditsAvailable, 'from_3d_file'),
    spec_sheet: downloads ? downloads.includes('spec_sheet') : null,
    files_available: downloads,
    // Ruby may offer sending only when the screen can really do it and has not already.
    can_send: Boolean(input.send?.available) && !input.send?.sent && version.improvable !== false,
    cannot_send_reason: input.send?.sent
      ? 'The changes were already sent.'
      : version.improvable === false
        ? 'This version cannot be revised.'
        : input.send?.available ? '' : 'Sending is not switched on yet. Changes are saved, not sent.',
    images: [
      ...input.photos.map((_, i) => ({ label: photoLabel(i), comment: '' })),
      ...input.pictures.map((p, i) => ({ label: addedLabel(i), comment: p.note.slice(0, 200) })),
    ],
    edits: Object.fromEntries(Object.entries(input.edits).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v!.slice(0, 300)])),
    changes: input.changes.slice(0, 30).map((c) => c.text.slice(0, 200)),
    metal_options: [...METAL_OPTIONS],
    piece_options: [...PIECE_OPTIONS],
  };
}

/** Every value Ruby was given, for the claim guard: she may repeat these numbers and no others. */
export function factsText(context: FixCallContext): string {
  const values = [
    context.piece_type, context.name, context.version, context.customer_words, context.requested_metal,
    context.requested_weight, context.calculated_weight, context.note_from_team,
  ].map((f) => f.value ?? '');
  // Same fallback as the service when the live price is missing (owner, 2026-12-09).
  values.push(`${context.price_credits.value ?? '140'} credits`);
  if (context.credits_available.value) values.push(`${context.credits_available.value} credits`);
  values.push(...context.images.flatMap((i) => [i.label, i.comment]), ...Object.values(context.edits));
  values.push(...context.changes.map((text, i) => `change ${i + 1} ${text}`), ...context.metal_options);
  return values.join(' | ');
}
