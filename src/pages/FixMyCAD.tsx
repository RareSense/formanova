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
import { fetchCadRings, fetchVersionDownloadLink, improveWorkflowFor, versionLabel, type CadRing } from '@/lib/cad-versions-api';
import { isFixMyCadEnabled } from '@/lib/feature-flags';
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
  const { available } = useCredits();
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
    />
  );
}

export default function FixMyCAD() {
  const { assetId } = useParams();
  const { user } = useAuth();
  if (!assetId || !user || !isFixMyCadEnabled(user.email)) return <Navigate to="/image-to-cad" replace />;
  return <FixMyCADVersion key={assetId} assetId={assetId} userId={user.id} />;
}
