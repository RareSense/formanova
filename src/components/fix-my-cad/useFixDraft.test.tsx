import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DraftRemote } from '@/lib/fix-my-cad/draft-api';
import type { FixDraft } from '@/lib/fix-my-cad/storage';
import { SAVE_DELAY_MS, useFixDraft } from './useFixDraft';

const KEY = 'formanova_fix_draft:u1:a1';
const draftOf = (id: string, updatedAt: number): FixDraft => ({
  v: 1, rev: 1, updatedAt, pictures: [], edits: {}, changes: [{ id, text: id, marks: [], picture: null, source: 'words' }],
});
const remote = (stored: FixDraft | null = null) => ({
  load: vi.fn(async () => stored), save: vi.fn(async (_asset: string, _draft: FixDraft) => {}),
});
const tick = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const open = async (account: DraftRemote) => {
  const hook = renderHook(() => useFixDraft('u1', 'a1', account));
  await tick();
  return hook;
};
const add = async (hook: Awaited<ReturnType<typeof open>>, id: string) => {
  await act(async () => { hook.result.current.update((d) => ({ ...d, changes: [...d.changes, draftOf(id, 0).changes[0]] })); });
};

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); });

describe('useFixDraft', () => {
  it('takes the account copy on a new device and keeps a local one', async () => {
    const hook = await open(remote(draftOf('there', 500)));
    expect(hook.result.current.draft.changes[0].id).toBe('there');
    expect(hook.result.current.status).toBe('Your marks are saved');
    expect(JSON.parse(localStorage.getItem(KEY)!).changes[0].id).toBe('there');
  });

  it('keeps the newer local copy and sends it up', async () => {
    localStorage.setItem(KEY, JSON.stringify(draftOf('here', 900)));
    const account = remote(draftOf('there', 500));
    const hook = await open(account);
    await tick(SAVE_DELAY_MS);
    expect(hook.result.current.draft.changes[0].id).toBe('here');
    expect(account.save.mock.calls[0][1].changes[0].id).toBe('here');
  });

  it('says saved only after the account answered, one save for quick changes', async () => {
    let answer!: () => void;
    const account = { load: vi.fn(async () => null), save: vi.fn(() => new Promise<void>((r) => { answer = r; })) };
    const hook = await open(account);
    expect(hook.result.current.status).toBeNull();
    await add(hook, 'one');
    await add(hook, 'two');
    expect(JSON.parse(localStorage.getItem(KEY)!).changes).toHaveLength(2);
    expect(hook.result.current.status).toBe('Saving...');
    await tick(SAVE_DELAY_MS);
    expect(account.save).toHaveBeenCalledTimes(1);
    expect(hook.result.current.status).toBe('Saving...');
    await act(async () => { answer(); });
    expect(hook.result.current.status).toBe('Your marks are saved');
  });

  it('says not saved yet when the account refuses, and the device keeps it', async () => {
    const account = { load: vi.fn(async () => null), save: vi.fn(async () => { throw new Error('500'); }) };
    const hook = await open(account);
    await add(hook, 'one');
    await tick(SAVE_DELAY_MS);
    expect(hook.result.current.status).toBe('Not saved yet. Kept on this device.');
    expect(JSON.parse(localStorage.getItem(KEY)!).changes).toHaveLength(1);
  });

  it('does not write over an account draft it never read', async () => {
    const account = remote(draftOf('there', 500));
    account.load.mockRejectedValueOnce(new Error('offline'));
    const hook = await open(account);
    await add(hook, 'here');
    await tick(SAVE_DELAY_MS);
    expect(account.save.mock.calls[0][1].changes.map((c) => c.id)).toEqual(['there', 'here']);
  });

  it('saves what is waiting when the screen closes', async () => {
    const account = remote();
    const hook = await open(account);
    await add(hook, 'one');
    hook.unmount();
    await tick();
    expect(account.save).toHaveBeenCalledTimes(1);
  });
});
