import { describe, it, expect, vi } from 'vitest';
import { keepLocally, retryUnsavedCalls, saveCallRecord, saveOnPageHide, type SaveDeps } from './post-call-save';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

function deps(save: SaveDeps['save']) {
  const store = memoryStorage();
  return { store, d: { save, sleep: async () => {}, storage: () => store } satisfies SaveDeps };
}

const rec = (id: string) => ({ call_session_id: id, turns: [] });

describe('post-call save', () => {
  it('saves and leaves no local copy', async () => {
    const save = vi.fn(async () => {});
    const { store, d } = deps(save);
    expect(await saveCallRecord('u1', rec('a'), d)).toBe(true);
    expect(save).toHaveBeenCalledWith(rec('a'));
    expect(store.getItem('ruby_unsaved_calls')).toBeNull();
  });

  it('retries, then keeps the record for the next visit of the same user only', async () => {
    const save = vi.fn<SaveDeps['save']>(async () => {
      throw new Error('down');
    });
    const { d } = deps(save);
    expect(await saveCallRecord('u1', rec('a'), d)).toBe(false);
    expect(save).toHaveBeenCalledTimes(3);
    save.mockReset();
    save.mockResolvedValue(undefined);
    expect(await retryUnsavedCalls('u2', d)).toBe(0);
    expect(save).not.toHaveBeenCalled();
    expect(await retryUnsavedCalls('u1', d)).toBe(1);
    expect(await retryUnsavedCalls('u1', d)).toBe(0);
  });

  it('replaces an earlier copy of the same call (early copy, then the final one)', async () => {
    const save = vi.fn(async () => {});
    const { d } = deps(save);
    keepLocally('u1', { ...rec('a'), recording: null }, d);
    keepLocally('u1', { ...rec('a'), recording: { final_sha256: 'x' } }, d);
    await retryUnsavedCalls('u1', d);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ ...rec('a'), recording: { final_sha256: 'x' } });
  });

  it('sends with keepalive when the tab closes and keeps a copy', async () => {
    const save = vi.fn(async () => {});
    const { store, d } = deps(save);
    saveOnPageHide('u1', rec('a'), d);
    expect(save).toHaveBeenCalledWith(rec('a'), { keepalive: true });
    expect(store.getItem('ruby_unsaved_calls')).toContain('"a"');
  });

  it('works without storage', async () => {
    const save = vi.fn(async () => {});
    expect(await saveCallRecord('u1', rec('a'), { save, sleep: async () => {}, storage: () => null })).toBe(true);
  });
});

describe('one call is never saved twice (owner, 2026-12-07)', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('the tab-hide save clears the local copy once the server answers', async () => {
    const save = vi.fn<SaveDeps['save']>(async () => {});
    const { store, d } = deps(save);
    saveOnPageHide('u1', rec('hide-ok'), d);
    await settle();
    expect(store.getItem('ruby_unsaved_calls')).toBeNull();
    expect(await retryUnsavedCalls('u1', d)).toBe(0);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('keeps the copy when the tab-hide save fails', async () => {
    const save = vi.fn<SaveDeps['save']>(async () => {
      throw new Error('down');
    });
    const { store, d } = deps(save);
    saveOnPageHide('u1', rec('hide-bad'), d);
    await settle();
    expect(store.getItem('ruby_unsaved_calls')).toContain('hide-bad');
  });

  it('a late tab-hide answer never drops a newer copy of the same call', async () => {
    let answer = () => {};
    const save = vi.fn<SaveDeps['save']>(() => new Promise<void>((r) => (answer = r)));
    const { store, d } = deps(save);
    saveOnPageHide('u1', rec('late'), d);
    keepLocally('u1', { ...rec('late'), ended_at: '2026-12-07T10:05:00Z' }, d);
    answer();
    await settle();
    expect(store.getItem('ruby_unsaved_calls')).toContain('10:05');
  });

  it('on the next visit, does not resend a record the server already has', async () => {
    const save = vi.fn<SaveDeps['save']>(async () => {});
    const { store, d } = deps(save);
    keepLocally('u1', rec('there'), d);
    expect(await retryUnsavedCalls('u1', { ...d, alreadySaved: async () => true })).toBe(0);
    expect(save).not.toHaveBeenCalled();
    expect(store.getItem('ruby_unsaved_calls')).toBeNull();
  });

  it('resends when the server cannot be asked', async () => {
    const save = vi.fn<SaveDeps['save']>(async () => {});
    const { d } = deps(save);
    keepLocally('u1', rec('unknown'), d);
    expect(await retryUnsavedCalls('u1', { ...d, alreadySaved: async () => Promise.reject(new Error('down')) })).toBe(1);
  });

  it('two retries at once send a record only once', async () => {
    const save = vi.fn<SaveDeps['save']>(async () => {});
    const { d } = deps(save);
    keepLocally('u1', rec('twice'), d);
    await Promise.all([retryUnsavedCalls('u1', d), retryUnsavedCalls('u1', d)]);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
