/**
 * Revise My CAD on a CAD page (owner 2026-12-10: keep the previous state, never a
 * blank screen). The press opens a small popup (Call AI / No call); the pick opens
 * the screen as an overlay over this page, which stays mounted under it, so closing
 * shows the page exactly as it was. Undefined press when the user is not on the
 * allow list, which leaves the Improve button exactly as it is.
 */
import { lazy, Suspense, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ReviseChoice, type ReviseMode } from '@/components/fix-my-cad/ReviseChoice';
import { isAdminEmail } from '@/lib/admin-utils';
import { isFixMyCadEnabled } from '@/lib/feature-flags';
import { hasLocalDraft } from '@/lib/fix-my-cad/storage';

const FixMyCadOverlay = lazy(() => import('@/components/fix-my-cad/FixMyCadOverlay'));

interface Open { assetId: string; mode: Exclude<ReviseMode, 'direct'>; from: string }

export function useFixMyCadEntry(
  email: string | undefined | null,
  userId: string | undefined | null,
  assetId: string | null | undefined,
  /** The old Improve press, for the popup's "Submit directly" (owner 2026-12-10). */
  direct?: () => void,
) {
  const location = useLocation();
  const enabled = isFixMyCadEnabled(email);
  // An old /image-to-cad/fix/:assetId link lands here with the version in the state (read once, at mount).
  const linked = (location.state as { fixMyCad?: string } | null)?.fixMyCad;
  const [choosing, setChoosing] = useState<string | null>(() => (enabled && linked ? linked : null));
  const [open, setOpen] = useState<Open | null>(null);

  const press = assetId && enabled ? () => setChoosing(assetId) : undefined;
  const element = (
    <>
      {choosing && (
        <ReviseChoice
          admin={isAdminEmail(email)}
          direct={Boolean(direct)}
          onClose={() => setChoosing(null)}
          onPick={(mode) => {
            if (mode === 'direct') { setChoosing(null); direct?.(); return; }
            setOpen({ assetId: choosing, mode, from: `${location.pathname}${location.search}` });
            setChoosing(null);
          }}
        />
      )}
      {open && userId && (
        <Suspense fallback={null}>
          <FixMyCadOverlay key={`${open.assetId}-${open.mode}`} {...open} userId={userId} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </>
  );
  return { press, element };
}

/** Owner 2026-12-10: the button shows "Draft" when unsent changes wait for this version, so they can come back. */
export function useFixMyCadDraft(userId: string | undefined | null, assetId: string | null | undefined, email: string | undefined | null) {
  // Read on every render: a short localStorage read, fresh when the overlay closes.
  return isFixMyCadEnabled(email) && hasLocalDraft(userId, assetId);
}
