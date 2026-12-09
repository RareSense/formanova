/**
 * Where an unsent fix is kept. For now: this browser only.
 *
 * The one place that knows that. Account saving replaces these two functions
 * (they are async already), and nothing else changes.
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
