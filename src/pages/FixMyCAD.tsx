/**
 * /image-to-cad/fix/:assetId: Improve My CAD for one saved CAD version. The call
 * card shows at once (owner 2026-12-10: no "opening" or "checking" screen first);
 * the version, its price and what it was made from load behind it. The screen
 * itself is FixScreen. Closing goes back to the CAD page address it came from;
 * after a submit, that page opens on the new improve run, so its progress shows.
 */
import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { FixScreen } from '@/components/fix-my-cad/FixScreen';
import type { FixInputs } from '@/components/fix-my-cad/RequestSheet';
import { useAuth } from '@/contexts/AuthContext';
import { useCredits } from '@/contexts/CreditsContext';
import { useEstimatedCost } from '@/hooks/use-estimated-cost';
import { useGenerations } from '@/contexts/GenerationsContext';
import {
  canImproveVersion, fetchCadRings, fetchVersionDownloadLink, improveWorkflowFor, isImprovementExhausted,
  isLegacyWorkflowRetired, versionLabel, type CadImproveStarted, type CadRing, type CadRingVersion,
} from '@/lib/cad-versions-api';
import { isFixMyCadEnabled, isFixMyCadSendEnabled } from '@/lib/feature-flags';
import { buildRequestFacts } from '@/lib/fix-my-cad/facts';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { findRunInputs, type RunInputs } from '@/lib/fix-my-cad/run-inputs';
import { returnAddress, submittedRunAddress } from '@/lib/fix-my-cad/return-address';

const PAGES_SEARCHED = 4;
const EMPTY_FACTS: RequestFacts = { words: '', pieceType: '', dimensions: '', metal: '', weightAsked: '', weightMade: '' };


async function findRing(assetId: string): Promise<CadRing | null> {
  for (let page = 0; page < PAGES_SEARCHED; page += 1) {
    const rings = await fetchCadRings(page);
    const found = rings.find((ring) => ring.versions.some((v) => v.asset_id === assetId));
    if (found || !rings.length) return found ?? null;
  }
  return null;
}

/** Why this version cannot be improved, in the user's words; null when it can. */
function unavailableReason(ring: CadRing, version: CadRingVersion): string | null {
  if (ring.improve_running) return 'This design is already being improved.';
  if (isImprovementExhausted(version)) return 'A review found nothing more to improve in this version.';
  if (isLegacyWorkflowRetired(version)) return 'This older design can no longer be improved.';
  return canImproveVersion(version) ? null : 'This version cannot be improved.';
}

function FixMyCADVersion({ assetId, userId }: { assetId: string; userId: string }) {
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/image-to-cad';
  const [ring, setRing] = useState<CadRing | null | undefined>(undefined);
  const [inputs, setInputs] = useState<FixInputs & { prompt: string | null; run: RunInputs | null }>(
    { status: 'loading', photos: [], prompt: null, run: null },
  );

  useEffect(() => {
    let cancelled = false;
    findRing(assetId)
      .then((found) => { if (!cancelled) setRing(found); })
      .catch(() => { if (!cancelled) setRing(null); });
    return () => { cancelled = true; };
  }, [assetId]);

  // The words and photos belong to the run that made version 1, not to a later improve.
  const rootRun = ring?.versions.find((v) => (v.position ?? 0) === 0)?.source_workflow_id;
  useEffect(() => {
    if (!ring) return;
    let cancelled = false;
    // Walks the history pages until the run is found (it can be older than the newest 100 runs).
    findRunInputs(rootRun)
      .then((run) => {
        if (cancelled) return;
        setInputs(run
          ? { status: 'ready', photos: run.photos, prompt: run.prompt, run }
          : { status: 'failed', photos: [], prompt: null, run: null });
      })
      .catch(() => { if (!cancelled) setInputs({ status: 'failed', photos: [], prompt: null, run: null }); });
    return () => { cancelled = true; };
  }, [ring, rootRun]);

  const version = ring?.versions.find((v) => v.asset_id === assetId);
  // The price Ruby says is the one the site would charge for this ring.
  const price = useEstimatedCost({ workflowName: improveWorkflowFor(ring) });
  const { available, refreshCredits } = useCredits();
  const { trackCadGeneration } = useGenerations();
  const sendOn = isFixMyCadSendEnabled();
  // The improve run a submit started. Every way out (Close, the call ending, Back) then opens it.
  const submitted = useRef<string | null>(null);
  const cadRoute = from.startsWith('/text-to-cad') ? '/text-to-cad' : '/image-to-cad';
  const close = () => navigate(submitted.current
    ? submittedRunAddress(from, submitted.current)
    : returnAddress(from, version?.source_workflow_id));

  if (ring === null || (ring && !version?.glb_url)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <p>Could not open this design. It may have been removed, or the connection failed.</p>
        <Button type="button" className="h-11 px-6" onClick={() => navigate(from)}>Go back</Button>
      </div>
    );
  }

  const specSheet = version?.downloads?.some((d) => d.kind === 'spec_sheet')
    ? async () => {
      try {
        const link = await fetchVersionDownloadLink(assetId, 'spec_sheet');
        const anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.download = link.filename;
        anchor.click();
      } catch {
        window.alert('The spec sheet could not be downloaded. Please try again.');
      }
    }
    : undefined;

  return (
    <FixScreen
      userId={userId}
      assetId={assetId}
      glbUrl={version?.glb_url ?? null}
      versionName={version ? versionLabel(version) : ''}
      jewelryType={ring?.jewelry_type}
      facts={version
        ? buildRequestFacts({ jewelryType: ring.jewelry_type, prompt: inputs.prompt, version, run: inputs.run })
        : EMPTY_FACTS}
      inputs={{ status: inputs.status, photos: inputs.photos }}
      onSpecSheet={specSheet}
      onClose={close}
      voice={{
        // The call waits behind the card until the version and its price are in.
        ready: Boolean(version) && !price.loading,
        version: version ?? {},
        priceCredits: price.cost,
        creditsAvailable: available,
      }}
      send={sendOn && ring && version ? {
        workflow: improveWorkflowFor(ring),
        priceCredits: price.loading ? null : price.cost,
        creditsAvailable: available,
        improvable: unavailableReason(ring, version) === null,
        unavailableReason: unavailableReason(ring, version),
        onStarted: (started: CadImproveStarted) => {
          // The same hand-off as the Improve button: the run is tracked like any generation.
          trackCadGeneration({
            workflowId: started.workflow_id,
            label: `Improve ${versionLabel(version)}`,
            cadRoute,
            ...(started.supervised === true ? { supervised: true } : {}),
          });
          submitted.current = started.workflow_id;
          void refreshCredits();
        },
      } : undefined}
    />
  );
}

export default function FixMyCAD() {
  const { assetId } = useParams();
  const { user } = useAuth();
  if (!assetId || !user || !isFixMyCadEnabled(user.email)) return <Navigate to="/image-to-cad" replace />;
  return <FixMyCADVersion key={assetId} assetId={assetId} userId={user.id} />;
}
