/**
 * Revise My CAD for one saved CAD version, as an overlay over the CAD page (owner
 * 2026-12-10: keep the previous state, never a blank screen). The CAD page stays
 * mounted underneath: closing without a submit just removes the overlay. After a
 * submit, the CAD page opens on the new improve run, so its progress shows.
 * The screen itself is FixScreen: with Ruby ('call') or with no call and no AI ('nocall').
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { FixScreen } from './FixScreen';
import { NoCallScreen } from './NoCallScreen';
import type { FixInputs } from './RequestSheet';
import { useCredits } from '@/contexts/CreditsContext';
import { useEstimatedCost } from '@/hooks/use-estimated-cost';
import { useGenerations } from '@/contexts/GenerationsContext';
import {
  canImproveVersion, fetchCadRings, fetchVersionDownloadLink, improveWorkflowFor, isImprovementExhausted,
  isLegacyWorkflowRetired, versionLabel, type CadImproveStarted, type CadRing, type CadRingVersion,
} from '@/lib/cad-versions-api';
import { isFixMyCadSendEnabled } from '@/lib/feature-flags';
import { buildRequestFacts } from '@/lib/fix-my-cad/facts';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { findRunInputs, type RunInputs } from '@/lib/fix-my-cad/run-inputs';
import { submittedRunAddress } from '@/lib/fix-my-cad/return-address';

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

export interface FixMyCadOverlayProps {
  assetId: string;
  userId: string;
  /** The CAD page address it was opened from (path and query). */
  from: string;
  /** 'call': with Ruby; 'nocall': the same screen with no call and no AI. */
  mode: 'call' | 'nocall';
  /** Removes the overlay. The CAD page under it was never unmounted. */
  onClose: () => void;
}

export function FixMyCadOverlay({ assetId, userId, from, mode, onClose }: FixMyCadOverlayProps) {
  const navigate = useNavigate();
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
  // Without a submit nothing moves: the CAD page under the overlay is as it was.
  const close = () => {
    if (submitted.current) navigate(submittedRunAddress(from, submitted.current));
    onClose();
  };

  if (ring === null || (ring && !version?.glb_url)) {
    return createPortal(
      <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-background/90 px-4 text-center backdrop-blur-2xl">
        <p>Could not open this design. It may have been removed, or the connection failed.</p>
        <Button type="button" className="h-11 px-6" onClick={onClose}>Go back</Button>
      </div>,
      document.body,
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

  const send = sendOn && ring && version ? {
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
  } : undefined;

  if (mode === 'nocall') {
    return (
      <NoCallScreen
        userId={userId}
        assetId={assetId}
        glbUrl={version?.glb_url ?? null}
        jewelryType={ring?.jewelry_type}
        originalWords={inputs.prompt ?? ''}
        onClose={close}
        send={send}
      />
    );
  }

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
      send={send}
    />
  );
}

export default FixMyCadOverlay;
