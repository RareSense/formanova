/** The unsent fix for one CAD version: loaded once, saved on every change. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_DRAFT, loadDraft, saveDraft, type FixDraft } from '@/lib/fix-my-cad/storage';

export function useFixDraft(userId: string, assetId: string) {
  const [draft, setDraft] = useState<FixDraft>(EMPTY_DRAFT);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const latest = useRef(draft);

  useEffect(() => {
    let cancelled = false;
    loadDraft(userId, assetId).then((stored) => {
      if (cancelled) return;
      latest.current = stored;
      setDraft(stored);
      setLoaded(true);
      if (stored !== EMPTY_DRAFT) setStatus('Saved on this device');
    });
    return () => { cancelled = true; };
  }, [userId, assetId]);

  const update = useCallback((change: (draft: FixDraft) => FixDraft) => {
    const next = change(latest.current);
    latest.current = next;
    setDraft(next);
    saveDraft(userId, assetId, next).then((ok) =>
      setStatus(ok ? 'Saved on this device' : 'This device could not save your changes. Keep this screen open.'));
  }, [userId, assetId]);

  return { draft, loaded, status, update };
}
