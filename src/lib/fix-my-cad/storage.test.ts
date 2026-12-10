import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_DRAFT, clearedDraft, hasLocalDraft, loadDraft, saveDraft } from './storage';

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe('fix-my-cad draft storage', () => {
  const draft = { ...EMPTY_DRAFT, changes: [{ id: 'c1', text: 'thicker', marks: [], picture: null, source: 'words' as const }] };

  it('keeps one draft per user and CAD version', async () => {
    await expect(saveDraft('u1', 'a1', draft)).resolves.toBe(true);
    await expect(loadDraft('u1', 'a1')).resolves.toEqual(draft);
    await expect(loadDraft('u2', 'a1')).resolves.toEqual(EMPTY_DRAFT);
    await expect(loadDraft('u1', 'a2')).resolves.toEqual(EMPTY_DRAFT);
  });

  it('reports a full device instead of throwing', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    await expect(saveDraft('u1', 'a1', draft)).resolves.toBe(false);
  });

  it('starts empty when what is stored is unreadable', async () => {
    localStorage.setItem('formanova_fix_draft:u1:a1', '{not json');
    await expect(loadDraft('u1', 'a1')).resolves.toEqual(EMPTY_DRAFT);
  });
});

describe('hasLocalDraft', () => {
  it('is true only for a stored draft with something in it', async () => {
    const { hasLocalDraft, saveDraft, EMPTY_DRAFT } = await import('./storage');
    localStorage.clear();
    expect(hasLocalDraft('u', 'a')).toBe(false);
    await saveDraft('u', 'a', EMPTY_DRAFT);
    expect(hasLocalDraft('u', 'a')).toBe(false);
    await saveDraft('u', 'a', { ...EMPTY_DRAFT, removedPhotos: [0] });
    expect(hasLocalDraft('u', 'a')).toBe(true);
    expect(hasLocalDraft(null, 'a')).toBe(false);
  });

  // Owner 2026-12-11: after a submit the button must not say Draft (removed photos used to keep it on).
  it('a submitted draft is cleared of everything that shows Draft, removed photos included', async () => {
    const draft = { ...EMPTY_DRAFT, changes: [{ id: 'c1', text: 'thicker', marks: [], picture: null, source: 'words' as const }] };
    await saveDraft('u1', 'a1', { ...draft, pictures: [{ id: 'p', src: 'x', note: '' }], edits: { metal: '18K' }, removedPhotos: [0] });
    expect(hasLocalDraft('u1', 'a1')).toBe(true);
    await saveDraft('u1', 'a1', clearedDraft({ ...draft, removedPhotos: [0] }));
    expect(hasLocalDraft('u1', 'a1')).toBe(false);
  });
});
