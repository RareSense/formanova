/**
 * The unsent fix for one CAD version. Kept on this device at once and in the
 * user's account about a second later; "saved" is said only after the server
 * answered. The newer of the two copies wins when the screen opens.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { accountDraft, mergeDrafts, type DraftRemote } from '@/lib/fix-my-cad/draft-api';
import { EMPTY_DRAFT, loadDraft, saveDraft, type FixDraft } from '@/lib/fix-my-cad/storage';

export const SAVE_DELAY_MS = 1000;
/** The screen does not wait longer than this for the account copy. */
const READ_LIMIT_MS = 5000;

const SAVED = 'Your marks are saved';
const SAVING = 'Saving...';
const NOT_SAVED = 'Not saved yet. Kept on this device.';
const NOWHERE = 'Not saved yet, and this device could not keep a copy. Keep this screen open.';

const withinLimit = <T,>(work: Promise<T>) => Promise.race([
  work,
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error('slow')), READ_LIMIT_MS)),
]);

const isEmpty = (d: FixDraft) => !d.changes.length && !d.pictures.length && !Object.keys(d.edits).length;

export function useFixDraft(userId: string, assetId: string, remote: DraftRemote = accountDraft) {
  const [draft, setDraft] = useState<FixDraft>(EMPTY_DRAFT);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const latest = useRef(draft);
  const account = useRef(remote);
  const sync = useRef({
    /** The account copy has been read, so writing over it loses nothing. */
    read: false,
    onDevice: true,
    timer: null as ReturnType<typeof setTimeout> | null,
    queue: Promise.resolve(),
  });

  const keep = useCallback((next: FixDraft) => {
    latest.current = next;
    setDraft(next);
    return saveDraft(userId, assetId, next).then((ok) => { sync.current.onDevice = ok; });
  }, [userId, assetId]);

  /** Writes the newest draft; one write at a time, in order. */
  const push = useCallback(() => {
    const state = sync.current;
    if (state.timer) clearTimeout(state.timer);
    state.timer = null;
    state.queue = state.queue.then(async () => {
      try {
        if (!state.read) {
          const server = await account.current.load(assetId);
          state.read = true;
          if (server) await keep(mergeDrafts(server, latest.current));
        }
        const sending = latest.current;
        await account.current.save(assetId, sending);
        if (latest.current === sending) setStatus(SAVED);
      } catch {
        setStatus(state.onDevice ? NOT_SAVED : NOWHERE);
      }
    });
  }, [assetId, keep]);

  const later = useCallback(() => {
    const state = sync.current;
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(push, SAVE_DELAY_MS);
    setStatus(SAVING);
  }, [push]);

  useEffect(() => {
    let cancelled = false;
    const state = sync.current;
    (async () => {
      const local = await loadDraft(userId, assetId);
      let server: FixDraft | null = null;
      let read = false;
      try {
        server = await withinLimit(account.current.load(assetId));
        read = true;
      } catch {
        // Offline or refused: work from this device, and read again before writing.
      }
      if (cancelled) return;
      state.read = read;
      if (server && (local === EMPTY_DRAFT || (server.updatedAt ?? 0) >= (local.updatedAt ?? 0))) {
        await keep(server);
        setStatus(SAVED);
      } else {
        latest.current = local;
        setDraft(local);
        if (!isEmpty(local)) {
          if (read) later();
          else setStatus(NOT_SAVED);
        }
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
      // Closing the screen does not drop what is waiting.
      if (state.timer) push();
    };
  }, [userId, assetId, keep, later, push]);

  const update = useCallback((change: (draft: FixDraft) => FixDraft) => {
    const next = change(latest.current);
    void keep({ ...next, rev: (latest.current.rev ?? 0) + 1, updatedAt: Date.now() });
    later();
  }, [keep, later]);

  return { draft, loaded, status, update };
}
