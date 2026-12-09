import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_DRAFT, loadDraft, saveDraft } from './storage';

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
