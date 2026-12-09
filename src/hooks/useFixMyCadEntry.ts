/**
 * The "Improve My CAD" press for the version on screen, or undefined when the user
 * is not on the allow list, which leaves the Improve button exactly as it is.
 */
import { useLocation, useNavigate } from 'react-router-dom';
import { isFixMyCadEnabled } from '@/lib/feature-flags';

export function useFixMyCadEntry(email: string | undefined | null, assetId: string | null | undefined) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (!assetId || !isFixMyCadEnabled(email)) return undefined;
  return () => navigate(`/image-to-cad/fix/${encodeURIComponent(assetId)}`, { state: { from: pathname } });
}
