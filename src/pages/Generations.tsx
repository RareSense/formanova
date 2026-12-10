import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { reloadPreservingSession } from '@/lib/reload-utils';
import {
  listAllMyWorkflows,
  getWorkflowDetails,
  fetchWorkflowCreditAudit,
  fetchCadResult,
  type WorkflowSummary,
} from '@/lib/generation-history-api';
import { extractPhotoThumbnail, extractCadTextData, extractProductShotThumbnail, extractJewelryDesignThumbnail } from '@/lib/generation-enrichment';
import { fetchUserAssets, getAssetDisplayName } from '@/lib/assets-api';
import {
  loadCache,
  saveCache,
  preloadImage,
  withTimeout,
  retryNullable,
  isVisibleGeneration,
  groupRingVersions,
  getAssetWorkflowId,
  getArtifactKey,
  getAssetArtifactKeys,
  type CachePayload,
} from '@/lib/generation-history-utils';
import { fetchCadRings, type CadRing } from '@/lib/cad-versions-api';
import { WorkflowSection, SectionIcons } from '@/components/generations/WorkflowSection';
import { ScissorGLBGrid } from '@/components/generations/ScissorGLBGrid';
import CADRuntimeErrorBoundary from '@/components/cad/CADRuntimeErrorBoundary';

const PER_PAGE = 5;

type SourceType = 'photo' | 'product_shot' | 'cad_render' | 'text_to_cad' | 'image_to_cad' | 'jewelry_design';

interface SectionState {
  workflows: WorkflowSummary[];
  page: number;
  totalPages: number;
  loading: boolean;
}

// ── Component ────────────────────────────────────────────────────────

export default function Generations() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  const [allWorkflows, setAllWorkflows] = useState<WorkflowSummary[]>([]);
  const [globalLoading, setGlobalLoading] = useState(true);
  /** Runs still arriving after the first ones are on screen (2026-12-10: so a partial list never looks like lost work). */
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadedCount, setLoadedCount] = useState(0);
  // Bumped when an inline upscale completes, to re-fetch the list so the new
  // upscaled generation appears as its own entry.
  const [refreshKey, setRefreshKey] = useState(0);
  /** Fires once per deep link so a later re-render cannot yank the page back. */
  const scrolledToLinkedRef = useRef(false);

  // Deep link from the result notification email: /generations?workflow=<id>.
  // Backend links here rather than attaching the file, so the download stays
  // behind auth. Wait for the list to render, then bring that run into view.
  useEffect(() => {
    const linked = searchParams.get('workflow')?.trim();
    if (!linked || globalLoading || scrolledToLinkedRef.current) return;
    const node = document.getElementById(`workflow-${linked}`);
    if (!node) return;   // not on this page, or filtered out
    scrolledToLinkedRef.current = true;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [searchParams, globalLoading, allWorkflows]);

  const [photoPage, setPhotoPage] = useState(1);
  const [productShotPage, setProductShotPage] = useState(1);
  const [jewelryDesignPage, setJewelryDesignPage] = useState(1);
  const [textCadPage, setTextCadPage] = useState(1);
  const [imageCadPage, setImageCadPage] = useState(1);
  const [inspirationCadPage, setInspirationCadPage] = useState(1);

  // Track enriched IDs + their data for sessionStorage persistence
  const enrichedRef = useRef<Record<string, Partial<WorkflowSummary>>>({});
  /** The vault as read once for this page load, for runs whose steps hold no model. */
  const ringsRef = useRef<CadRing[]>([]);
  const generatedAssetNamesRef = useRef<{
    byAssetId: Record<string, string>;
    byWorkflowId: Record<string, string>;
    byArtifactKey: Record<string, string>;
  }>({ byAssetId: {}, byWorkflowId: {}, byArtifactKey: {} });

  const resolveGeneratedAssetName = useCallback((workflow: WorkflowSummary): string | null => {
    const maps = generatedAssetNamesRef.current;
    const artifactKey = getArtifactKey(workflow.glb_url);
    return (
      workflow.output_asset_name ||
      (workflow.output_asset_id ? maps.byAssetId[workflow.output_asset_id] : undefined) ||
      maps.byWorkflowId[workflow.workflow_id] ||
      (artifactKey ? maps.byArtifactKey[artifactKey] : undefined) ||
      null
    );
  }, []);

  // ── Step 1: Fetch workflow list — use cache for instant load ──────
  useEffect(() => {
    if (!user) return;

    // Try cache first for instant render
    const cached = loadCache();
    if (cached) {
      const visibleCachedWorkflows = cached.workflows.filter(isVisibleGeneration);
      const normalizedEnriched = Object.fromEntries(
        Object.entries(cached.enriched).filter(([workflowId, data]) => {
          const workflow = visibleCachedWorkflows.find((w) => w.workflow_id === workflowId);
          if (!workflow) return false;
          if (Object.keys(data).length === 0) return false;
          if ((workflow?.source_type === 'product_shot' || workflow?.source_type === 'jewelry_design') && data.thumbnail_url === '') return false;
          const isCad = workflow?.source_type === 'text_to_cad' || workflow?.source_type === 'image_to_cad';
          if (isCad && data.screenshots !== undefined && !data.glb_url) return false;
          return true;
        }),
      );
      // Apply cached enrichment data on top of workflow list
      const hydrated = visibleCachedWorkflows.map(w => {
        const e = normalizedEnriched[w.workflow_id];
        return e ? { ...w, ...e } : w;
      });
      setAllWorkflows(hydrated);
      enrichedRef.current = normalizedEnriched;
      // Preload all cached thumbnail images into browser cache
      Object.values(normalizedEnriched).forEach(e => {
        if (e.thumbnail_url) preloadImage(e.thumbnail_url);
      });
      setGlobalLoading(false);
      if (import.meta.env.DEV) console.log('[Generations] loaded from cache:', cached.workflows.length, 'workflows');
    }

    // Always fetch fresh in background
    const controller = new AbortController();
    // Runs already on screen (from the cache or from the first pages): a slow page must not
    // turn them into "Request timed out" (2026-12-10: one 6.9 MB page took 86 s).
    let shown = Boolean(cached);
    const safetyTimeout = setTimeout(() => {
      console.warn('[Generations] Safety timeout — forcing loading off');
      setGlobalLoading(false);
      if (!shown) setError('Request timed out. Please try again.');
    }, 45000);
    // Without a cache, show runs as their pages land instead of waiting for all of them.
    const onProgress = cached ? undefined : (soFar: WorkflowSummary[]) => {
      if (controller.signal.aborted) return;
      const visibleSoFar = soFar.filter(w => w.source_type !== 'unknown' && isVisibleGeneration(w));
      if (!visibleSoFar.length) return;
      shown = true;
      setLoadingMore(true);
      setLoadedCount(soFar.length);
      setAllWorkflows(visibleSoFar.map(w => ({ ...w, ...(enrichedRef.current[w.workflow_id] ?? {}) })));
      setGlobalLoading(false);
    };

    (async () => {
      try {
        if (!cached) setGlobalLoading(true);
        const rawWorkflows = await listAllMyWorkflows(onProgress);
        if (controller.signal.aborted) return;
        const visible = rawWorkflows.filter(w => w.source_type !== 'unknown' && isVisibleGeneration(w));
        // A ring and its improvements are separate runs, so they filled a row
        // each while all showing the same ring. The vault knows which belong
        // together; anything it does not know passes through untouched, and a
        // vault that cannot be reached leaves the list exactly as it was.
        const rings = await fetchCadRings().catch(() => []);
        ringsRef.current = rings;
        const workflows = groupRingVersions(visible, rings);
        if (import.meta.env.DEV) console.log('[Generations] fetched:', rawWorkflows.length, '→ valid:', workflows.length);

        // Build generated asset name maps. Some older workflow rows do not expose
        // output_asset_id, so also match by metadata.workflow_id when available.
        const assetNameMap: Record<string, string> = {};
        const workflowAssetNameMap: Record<string, string> = {};
        const artifactAssetNameMap: Record<string, string> = {};
        try {
          const [photos, cads] = await Promise.all([
            fetchUserAssets('generated_photo', 0, 100),
            fetchUserAssets('generated_cad', 0, 100),
          ]);
          [...photos.items, ...cads.items].forEach(a => {
            const name = getAssetDisplayName(a);
            if (!name) return;
            assetNameMap[a.id] = name;
            const workflowId = getAssetWorkflowId(a);
            if (workflowId) workflowAssetNameMap[workflowId] = name;
            getAssetArtifactKeys(a).forEach(key => {
              artifactAssetNameMap[key] = name;
            });
          });
        } catch { /* non-fatal — names just won't show */ }

        generatedAssetNamesRef.current = {
          byAssetId: assetNameMap,
          byWorkflowId: workflowAssetNameMap,
          byArtifactKey: artifactAssetNameMap,
        };

        // Re-apply enriched data + asset names
        const merged = workflows.map(w => {
          const e = enrichedRef.current[w.workflow_id];
          const hydrated = { ...w, ...(e ?? {}) };
          const output_asset_name = resolveGeneratedAssetName(hydrated);
          return { ...hydrated, ...(output_asset_name ? { output_asset_name } : {}) };
        });
        setAllWorkflows(merged);
        saveCache(merged, enrichedRef.current);
      } catch (err: any) {
        console.error('[Generations] fetch error:', err);
        if (err.name !== 'AuthExpiredError' && !shown) {
          setError('Could not load your generation history. Please try again.');
        }
      } finally {
        clearTimeout(safetyTimeout);
        setGlobalLoading(false);
        if (!controller.signal.aborted) setLoadingMore(false);
      }
    })();

    return () => { clearTimeout(safetyTimeout); controller.abort(); };
  }, [resolveGeneratedAssetName, user, refreshKey]);

  // ── Pagination helper ─────────────────────────────────────────────
    const getSection = useCallback(
    (source: SourceType, page: number, requireImage = false, all = false): SectionState => {
      const isCadSource = source === 'text_to_cad' || source === 'image_to_cad';
      const filtered = allWorkflows.filter((w) => {
        if (w.source_type !== source || !isVisibleGeneration(w)) return false;
        // Skip photo/product_shot/cad_render cards that enriched but have no thumbnail
        if (requireImage && w.thumbnail_url === '') return false;
        // Successful CAD runs without an artifact are not actionable.
        if (isCadSource && w.screenshots !== undefined && !w.glb_url) return false;
        return true;
      });
      const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
      const start = (page - 1) * PER_PAGE;
      return {
        workflows: all ? filtered : filtered.slice(start, start + PER_PAGE),
        page,
        totalPages,
        loading: globalLoading,
      };
    },
    [allWorkflows, globalLoading],
  );

  const photoSection = getSection('photo', photoPage, true);
  const productShotSection = getSection('product_shot', productShotPage, true);
  const jewelryDesignSection = getSection('jewelry_design', jewelryDesignPage, true);
  // CAD runs carry the flow that started them; older runs fall back to their inputs.
  const cadFlow = (w: WorkflowSummary) => w.client_flow ?? (w.source_type === 'text_to_cad' ? 'idea' : 'image');
  const getCadSection = (flow: 'image' | 'idea' | 'inspiration', page: number): SectionState => {
    const cad = [...getSection('text_to_cad', 1, false, true).workflows, ...getSection('image_to_cad', 1, false, true).workflows]
      .filter((w) => cadFlow(w) === flow)
      .sort((a, b) => (b.created_at > a.created_at ? 1 : -1));
    const totalPages = Math.max(1, Math.ceil(cad.length / PER_PAGE));
    return { workflows: cad.slice((page - 1) * PER_PAGE, page * PER_PAGE), page, totalPages, loading: globalLoading };
  };
  const textCadSection = getCadSection('idea', textCadPage);
  const imageCadSection = getCadSection('image', imageCadPage);
  const inspirationCadSection = getCadSection('inspiration', inspirationCadPage);

  // Only the cards on the pages being shown are enriched and audited. History
  // now holds every run, so walking all of them first left the shown cards
  // waiting behind hundreds of hidden ones.
  const shownIdsKey = [photoSection, productShotSection, jewelryDesignSection, textCadSection, imageCadSection, inspirationCadSection]
    .flatMap(s => s.workflows.map(w => w.workflow_id))
    .join(',');

  // ── Step 2: Enrich workflows with throttled concurrency ──────────
  useEffect(() => {
    if (globalLoading || allWorkflows.length === 0) return;

    const shownIds = new Set(shownIdsKey.split(','));
    const allUnenriched = allWorkflows.filter(
      w => shownIds.has(w.workflow_id) &&
           w.thumbnail_url === undefined && !enrichedRef.current[w.workflow_id] &&
           isVisibleGeneration(w)
    );

    if (allUnenriched.length === 0) return;

    // Mark immediately to prevent duplicate fetches. A page change cancels this
    // run, so cards still holding this marker are released to be fetched again.
    const pending: Partial<WorkflowSummary> = {};
    allUnenriched.forEach(w => {
      enrichedRef.current[w.workflow_id] = pending;
    });

    let cancelled = false;

    const applyEnrichment = (id: string, data: Partial<WorkflowSummary>) => {
      enrichedRef.current[id] = data;
      setAllWorkflows(prev =>
        prev.map(w => {
          if (w.workflow_id !== id) return w;
          const hydrated = { ...w, ...data };
          const output_asset_name = resolveGeneratedAssetName(hydrated);
          return { ...hydrated, ...(output_asset_name ? { output_asset_name } : {}) };
        })
      );
    };

    // Throttled sequential-batch enrichment (3 at a time with delay)
    (async () => {
      for (let i = 0; i < allUnenriched.length; i += 3) {
        if (cancelled) return;
        const batch = allUnenriched.slice(i, i + 3);
        await Promise.allSettled(
          batch.map(async (wf) => {
            if (wf.source_type === 'text_to_cad' || wf.source_type === 'image_to_cad') {
              const details = await retryNullable(
                () => withTimeout(getWorkflowDetails(wf.workflow_id), 5000),
                2,
              );
              if (!details) {
                if (!cancelled) applyEnrichment(wf.workflow_id, {
                  thumbnail_url: '',
                  screenshots: [],
                  glb_url: null,
                });
                return;
              }
              let stepData: Partial<WorkflowSummary> = extractCadTextData(details.steps ?? []);
              // A supervised run's history has no steps, so its model is the
              // version it delivered, which the vault already listed above.
              if (!stepData.glb_url && wf.status === 'completed' && wf.output_asset_id) {
                const delivered = ringsRef.current
                  .flatMap((ring) => ring.versions ?? [])
                  .find((version) => version.asset_id === wf.output_asset_id);
                if (delivered?.glb_url) {
                  stepData = {
                    ...stepData,
                    glb_url: delivered.glb_url,
                    threedm_url: stepData.threedm_url ?? delivered.threedm_url ?? null,
                    ...(delivered.thumbnail_url ? { thumbnail_url: delivered.thumbnail_url } : {}),
                  };
                }
              }
              if (!cancelled) applyEnrichment(wf.workflow_id, stepData);

              // /result blocks until a run ends, so a run still in progress
              // (a supervised one can take a day) is never asked. Only rows
              // that have finished, either way, fall back to it.
              const finished = wf.status === 'completed' || wf.status === 'failed';
              if (!stepData.glb_url && finished) {
                const cadResult = await withTimeout(fetchCadResult(wf.workflow_id), 5000);
                if (!cancelled && cadResult && (cadResult.glb_url || cadResult.threedm_url)) {
                  applyEnrichment(wf.workflow_id, {
                    ...stepData,
                    glb_url: cadResult.glb_url,
                    threedm_url: cadResult.threedm_url,
                  });
                }
              }
              return;
            }
            if (wf.source_type === 'product_shot' || wf.source_type === 'jewelry_design') {
              const details = await retryNullable(
                () => withTimeout(getWorkflowDetails(wf.workflow_id), 5000),
                2,
              );
              if (!details) {
                if (!cancelled) applyEnrichment(wf.workflow_id, { thumbnail_url: '' });
                return;
              }
              const thumbnail_url = wf.source_type === 'jewelry_design'
                ? extractJewelryDesignThumbnail(details.steps ?? [])
                : extractProductShotThumbnail(details.steps ?? []);
              if (thumbnail_url) preloadImage(thumbnail_url);
              if (!cancelled) applyEnrichment(wf.workflow_id, { thumbnail_url: thumbnail_url ?? '' });
              return;
            }
            const details = await retryNullable(
              () => withTimeout(getWorkflowDetails(wf.workflow_id), 5000),
              2,
            );
            if (!details) {
              if (!cancelled) applyEnrichment(wf.workflow_id, { thumbnail_url: '' });
              return;
            }
            const thumbnail_url = extractPhotoThumbnail(details.steps ?? []);
            if (thumbnail_url) preloadImage(thumbnail_url);
            if (!cancelled) applyEnrichment(wf.workflow_id, { thumbnail_url: thumbnail_url ?? '' });
          })
        );

        if (cancelled) return;
        saveCache(allWorkflows, enrichedRef.current);

        // Small delay between batches to avoid hammering the backend
        if (i + 3 < allUnenriched.length) {
          await new Promise(r => setTimeout(r, 300));
        }
      }
    })();

    return () => {
      cancelled = true;
      allUnenriched.forEach(w => {
        if (enrichedRef.current[w.workflow_id] === pending) delete enrichedRef.current[w.workflow_id];
      });
    };
  }, [allWorkflows.length, shownIdsKey, globalLoading, resolveGeneratedAssetName]);

  // ── Step 3: Fetch credit audit — throttled, only visible page items first
  const auditFetchedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (globalLoading || allWorkflows.length === 0) return;

    const shownIds = new Set(shownIdsKey.split(','));
    const needsAudit = allWorkflows.filter(
      w => shownIds.has(w.workflow_id) &&
           w.credits_spent === undefined &&
           !auditFetchedRef.current.has(w.workflow_id) &&
           isVisibleGeneration(w)
    );

    if (needsAudit.length === 0) return;

    needsAudit.forEach(w => auditFetchedRef.current.add(w.workflow_id));
    // A page change cancels this run; cards not yet audited are released.
    const audited = new Set<string>();

    let cancelled = false;

    (async () => {
      // Process in small batches of 3 with delays
      for (let i = 0; i < needsAudit.length; i += 3) {
        if (cancelled) return;
        const batch = needsAudit.slice(i, i + 3);
        const results = await Promise.allSettled(
          batch.map(async wf => {
            const credits = await retryNullable(
              () => withTimeout(fetchWorkflowCreditAudit(wf.workflow_id), 5000),
              3,
            );
            return { id: wf.workflow_id, credits_spent: credits };
          })
        );

        if (cancelled) return;
        batch.forEach(wf => audited.add(wf.workflow_id));

        const updates: Record<string, number | null> = {};
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value) {
            updates[r.value.id] = r.value.credits_spent;
          }
        }
        if (Object.keys(updates).length > 0) {
          setAllWorkflows(prev =>
            prev.map(w => updates[w.workflow_id] !== undefined
              ? { ...w, credits_spent: updates[w.workflow_id] }
              : w
            )
          );
        }

        if (i + 3 < needsAudit.length) {
          await new Promise(r => setTimeout(r, 500));
        }
      }
    })();

    return () => {
      cancelled = true;
      needsAudit.forEach(w => {
        if (!audited.has(w.workflow_id)) auditFetchedRef.current.delete(w.workflow_id);
      });
    };
  }, [allWorkflows.length, shownIdsKey, globalLoading]);

  return (
    <>
      <Helmet>
        <title>My Generations | FormaNova</title>
        <meta name="description" content="View and manage your AI-generated jewelry photoshoots and CAD models. Download, share, or revisit past creations." />
        <link rel="canonical" href="/generations" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
    <div className="min-h-[calc(100vh-5rem)] bg-background py-6 px-6 md:px-12 lg:px-16">
      <div className="max-w-7xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mb-10"
        >
          <div className="max-w-2xl">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 font-mono text-[9px] tracking-[0.3em] text-muted-foreground uppercase hover:text-foreground transition-colors mb-2"
            >
              <ArrowLeft className="h-3 w-3" />
              Dashboard
            </Link>
            <h1 className="font-display text-4xl uppercase tracking-wide text-foreground md:text-5xl">
              Generations
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Review, rename, download, and reopen your generated jewelry assets.
            </p>
          </div>
        </motion.div>

        {loadingMore && !error && (
          <p role="status" className="mb-6 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading all your generations… {loadedCount} so far
          </p>
        )}

        {error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="marta-frame p-8 flex flex-col items-center justify-center text-center mb-10"
          >
            <AlertCircle className="h-8 w-8 text-destructive mb-3" />
            <p className="font-mono text-[11px] tracking-wider text-destructive mb-4">
              {error}
            </p>
            <Button
              onClick={() => reloadPreservingSession()}
              variant="outline"
              className="font-mono text-[10px] tracking-wider uppercase"
            >
              Retry
            </Button>
          </motion.div>
        )}

        {!error && (
          <>
            <WorkflowSection
              title="Model Shot"
              subtitle="Jewelry photo to on-model imagery"
              icon={SectionIcons.photo}
              workflows={photoSection.workflows}
              loading={photoSection.loading}
              currentPage={photoSection.page}
              totalPages={photoSection.totalPages}
              columns={5}
              onPageChange={setPhotoPage}
              onWorkflowClick={() => {}}
              onUpscaled={() => setRefreshKey(k => k + 1)}
            />

            <WorkflowSection
              title="Product Shot"
              subtitle="AI-generated product photography"
              icon={SectionIcons.productShot}
              workflows={productShotSection.workflows}
              loading={productShotSection.loading}
              currentPage={productShotSection.page}
              totalPages={productShotSection.totalPages}
              columns={5}
              onPageChange={setProductShotPage}
              onWorkflowClick={() => {}}
              onUpscaled={() => setRefreshKey(k => k + 1)}
            />

            <WorkflowSection
              title="Jewelry Designs"
              subtitle="Design pictures from CAD Studio"
              icon={SectionIcons.jewelryDesign}
              workflows={jewelryDesignSection.workflows}
              loading={jewelryDesignSection.loading}
              currentPage={jewelryDesignSection.page}
              totalPages={jewelryDesignSection.totalPages}
              columns={5}
              onPageChange={setJewelryDesignPage}
              onWorkflowClick={() => {}}
            />

            <CADRuntimeErrorBoundary
              title="CAD Previews Unavailable"
              description="The 3D preview grid hit a rendering problem. Your generation history is still available."
              resetKeys={[textCadPage, imageCadPage, inspirationCadPage]}
            >
              <ScissorGLBGrid>
                <WorkflowSection
                  title="CAD from Idea"
                  subtitle="CAD models from your words or sketches"
                  icon={SectionIcons.textToCad}
                  workflows={textCadSection.workflows}
                  loading={textCadSection.loading}
                  currentPage={textCadSection.page}
                  totalPages={textCadSection.totalPages}
                  columns={3}
                  indexOffset={(textCadPage - 1) * PER_PAGE}
                  onPageChange={setTextCadPage}
                  onWorkflowClick={() => {}}
                />
                {imageCadSection && (
                  <WorkflowSection
                    title="CAD from Image"
                    subtitle="CAD models from photos of a piece"
                    icon={SectionIcons.imageToCad}
                    workflows={imageCadSection.workflows}
                    loading={imageCadSection.loading}
                    currentPage={imageCadSection.page}
                    totalPages={imageCadSection.totalPages}
                    columns={3}
                    indexOffset={(imageCadPage - 1) * PER_PAGE}
                    onPageChange={setImageCadPage}
                    onWorkflowClick={() => {}}
                  />
                )}
                {inspirationCadSection.workflows.length > 0 && (
                  <WorkflowSection
                    title="CAD from Inspiration"
                    subtitle="CAD models inspired by your pictures"
                    icon={SectionIcons.imageToCad}
                    workflows={inspirationCadSection.workflows}
                    loading={inspirationCadSection.loading}
                    currentPage={inspirationCadSection.page}
                    totalPages={inspirationCadSection.totalPages}
                    columns={3}
                    indexOffset={(inspirationCadPage - 1) * PER_PAGE}
                    onPageChange={setInspirationCadPage}
                    onWorkflowClick={() => {}}
                  />
                )}
              </ScissorGLBGrid>
            </CADRuntimeErrorBoundary>

          </>
        )}
      </div>
    </div>
    </>
  );
}
