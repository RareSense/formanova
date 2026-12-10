/**
 * /image-to-cad/fix/:assetId, kept for old links: Revise My CAD now opens over the
 * CAD page (owner 2026-12-10: keep the previous state, never a blank screen), so
 * this address hands the version to that page, which opens the Revise popup.
 */
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { isFixMyCadEnabled } from '@/lib/feature-flags';

export default function FixMyCAD() {
  const { assetId } = useParams();
  const { user } = useAuth();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const to = from?.startsWith('/text-to-cad') ? from : from?.startsWith('/image-to-cad') ? from : '/image-to-cad';
  if (!assetId || !user || !isFixMyCadEnabled(user.email)) return <Navigate to="/image-to-cad" replace />;
  return <Navigate to={to} replace state={{ fixMyCad: assetId }} />;
}
