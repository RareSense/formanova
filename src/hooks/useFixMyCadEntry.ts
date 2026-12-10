/**
 * The "Improve My CAD" press for the version on screen, or undefined when the user
 * is not on the allow list, which leaves the Improve button exactly as it is.
 */
import { useLocation, useNavigate } from 'react-router-dom';
import { isFixMyCadEnabled } from '@/lib/feature-flags';
import { hasLocalDraft } from '@/lib/fix-my-cad/storage';

export function useFixMyCadEntry(email: string | undefined | null, assetId: string | null | undefined) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  if (!assetId || !isFixMyCadEnabled(email)) return undefined;
  return () => navigate(`/image-to-cad/fix/${encodeURIComponent(assetId)}`, { state: { from: `${pathname}${search}` } });
}

/** Owner 2026-12-10: the Improve button shows "Draft" when unsent changes wait for this version, so they can come back. */
export function useFixMyCadDraft(userId: string | undefined | null, assetId: string | null | undefined, email: string | undefined | null) {
  // Read on every render: a short localStorage read, fresh when they come back from the call screen.
  return isFixMyCadEnabled(email) && hasLocalDraft(userId, assetId);
}
