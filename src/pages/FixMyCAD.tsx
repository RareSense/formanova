/**
 * /image-to-cad/fix/:assetId: Improve My CAD for one saved CAD version. Loads the
 * version and what it was made from; the screen itself is FixScreen.
 */
import { useEffect, useState } from 'react';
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
import { callLanguage } from '@/lib/fix-my-cad/call-language';
import { listMyWorkflows } from '@/lib/generation-history-api';

const PAGES_SEARCHED = 4;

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
  const [inputs, setInputs] = useState<FixInputs & { prompt: string | null }>({ status: 'loading', photos: [], prompt: null });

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
    const failed = () => { if (!cancelled) setInputs({ status: 'failed', photos: [], prompt: null }); };
    listMyWorkflows(100, 0)
      .then((rows) => {
        const row = rows.find((r) => r.workflow_id === rootRun);
        if (!row) return failed();
        if (!cancelled) setInputs({ status: 'ready', photos: row.reference_image_urls ?? [], prompt: row.prompt ?? null });
      })
      .catch(failed);
    return () => { cancelled = true; };
  }, [ring, rootRun]);

  const version = ring?.versions.find((v) => v.asset_id === assetId);
  // The price Ruby says is the one the site would charge for this ring.
  const price = useEstimatedCost({ workflowName: improveWorkflowFor(ring) });
  const { available, refreshCredits } = useCredits();
  const { trackCadGeneration } = useGenerations();
  const sendOn = isFixMyCadSendEnabled();
  const close = () => navigate(version?.source_workflow_id
    ? `${from}?workflow_id=${encodeURIComponent(version.source_workflow_id)}`
    : from);

  if (ring === undefined) {
    return <p role="status" className="flex min-h-[60vh] items-center justify-center px-4 text-center text-muted-foreground">Opening your design...</p>;
  }
  if (!ring || !version?.glb_url) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <p>Could not open this design. It may have been removed, or the connection failed.</p>
        <Button type="button" className="h-11 px-6" onClick={() => navigate(from)}>Go back</Button>
      </div>
    );
  }

  const specSheet = version.downloads?.some((d) => d.kind === 'spec_sheet')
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
      glbUrl={version.glb_url}
      versionName={versionLabel(version)}
      jewelryType={ring.jewelry_type}
      facts={buildRequestFacts({ jewelryType: ring.jewelry_type, prompt: inputs.prompt, version })}
      inputs={{ status: inputs.status, photos: inputs.photos }}
      onSpecSheet={specSheet}
      onClose={close}
      voice={{
        ready: !price.loading,
        language: callLanguage(navigator.language),
        version,
        priceCredits: price.cost,
        creditsAvailable: available,
      }}
      send={sendOn ? {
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
            cadRoute: '/image-to-cad',
            ...(started.supervised === true ? { supervised: true } : {}),
          });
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
