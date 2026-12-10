/**
 * The unsent fix and its copy in this browser. The account copy is in
 * draft-api.ts; this one is what keeps the work when that save fails.
 */
import type { Mark } from './marks';
import type { RequestFacts } from './facts';

export interface FixChange {
  id: string;
  /** The user's own words, confirmed with a yes. */
  text: string;
  marks: Mark[];
  /** The marked picture as a small JPEG data URL; null for a words-only change. */
  picture: string | null;
  source: 'view' | 'photo' | 'words';
  /** Set when the change is an edit of one request line (request-edit.ts); removing it puts the line back. */
  field?: 'pieceType' | 'metal' | 'dimensions' | 'weightAsked' | 'words';
}

export interface AddedPicture {
  id: string;
  src: string;
  note: string;
}

export interface FixDraft {
  v: 1;
  changes: FixChange[];
  pictures: AddedPicture[];
  /** Only the request fields the user edited; the originals stay untouched. */
  edits: Partial<RequestFacts>;
  /** Count and time of the last edit, to tell which of two copies is newer. */
  rev?: number;
  updatedAt?: number;
}

export const EMPTY_DRAFT: FixDraft = { v: 1, changes: [], pictures: [], edits: {} };

const key = (userId: string, assetId: string) => `formanova_fix_draft:${userId}:${assetId}`;

export async function loadDraft(userId: string, assetId: string): Promise<FixDraft> {
  try {
    const stored = JSON.parse(localStorage.getItem(key(userId, assetId)) ?? 'null');
    if (stored?.v === 1 && Array.isArray(stored.changes) && Array.isArray(stored.pictures)) {
      return { ...EMPTY_DRAFT, ...stored };
    }
  } catch {
    // Unreadable or blocked storage: start empty.
  }
  return EMPTY_DRAFT;
}

/** False when the device would not keep it (storage full or blocked). */
export async function saveDraft(userId: string, assetId: string, draft: FixDraft): Promise<boolean> {
  try {
    localStorage.setItem(key(userId, assetId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}
