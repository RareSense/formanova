/**
 * Generation History API
 * Fetches workflow history from the backend using relative /api paths.
 * Uses authenticatedFetch for JWT Bearer auth.
 */

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { azureUriToUrl } from '@/lib/azure-utils';
import { fetchCadResult } from '@/lib/cad-result-api';
const __DEV__ = import.meta.env.DEV;

// Re-exported so existing imports (WorkflowCard.tsx, useImageToCADWorkflow.ts,
// etc.) keep working — the fetch/parse logic itself now
// lives in cad-result-api.ts (split out to stay under AI_RULES.md's file-size
// guideline).
export { fetchCadResult };

// ─── Types ──────────────────────────────────────────────────────────

export type SourceType = 'photo' | 'product_shot' | 'cad_render' | 'text_to_cad' | 'image_to_cad' | 'jewelry_design' | 'unknown';

export interface WorkflowSummary {
  workflow_id: string;
  name: string;
  status: string;
  created_at: string;
  finished_at: string | null;
  source_type: SourceType;
  /** Optional thumbnail extracted from workflow details (populated client-side) */
  thumbnail_url?: string;
  /** All angle screenshots for Text-to-CAD workflows (populated client-side) */
  screenshots?: { angle: string; url: string }[];
  /** GLB download URL (populated client-side from workflow details) */
  glb_url?: string | null;
  /** GLB file name extracted from the azure URI */
  glb_filename?: string | null;
  /** Machinable Rhino file returned by ring_cad_nurbs_v1 */
  threedm_url?: string | null;
  /** AI model tier used (e.g. 'gemini', 'claude-sonnet', 'claude-opus') — populated client-side */
  ai_model?: string | null;
  /** Mode from workflow input (e.g. 'lite', 'standard', 'premium') — available in list response */
  mode?: string | null;
  /** Total credits spent on this generation — populated from /credits/audit endpoint */
  credits_spent?: number | null;
  /** UUID of the vault asset produced by this run, or null for failed/pre-vault runs */
  output_asset_id?: string | null;
  /** User-friendly name from the vault asset (e.g. "Photoshoot 3") — populated during enrichment */
  output_asset_name?: string | null;
  /** Text-to-CAD design brief the user typed for this run, if any. Empty/absent for image_to_cad. */
  prompt?: string | null;
  /** Reference images the user uploaded for this run, resolved to same-origin artifact-proxy URLs. Empty for text_to_cad. */
  reference_image_urls?: string[];
  /** Asset ids and content hashes of those reference images, to find the run a reused image came from. */
  reference_image_keys?: string[];
  /** The CAD flow that started the run (stored in the payload as client_flow). */
  client_flow?: "image" | "idea" | "inspiration" | null;
  /** The run's request as the backend returned it (denormalised payload), for readers that need more than the fields above. */
  input?: Record<string, unknown> | null;
}

export interface WorkflowStep {
  tool: string;
  version: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  deterministic: boolean;
  took_ms: number;
  at: string;
  /** New API fields */
  node_instance_id?: string;
  is_success?: boolean;
  output_data?: Record<string, unknown>;
  attempt_seq?: number;
  created_at?: string;
}

export interface WorkflowDetail {
  summary: {
    id: string;
    name: string;
    status: string;
    created_at: string;
    finished_at: string | null;
  };
  steps: WorkflowStep[];
}

function extractOutputAssetId(workflow: any): string | null {
  return (
    workflow.output_asset_id ??
    workflow.output_asset?.id ??
    workflow.output_asset?.asset_id ??
    workflow.result?.output_asset_id ??
    workflow.result?.output_asset?.id ??
    null
  );
}

function extractOutputAssetName(workflow: any): string | null {
  return (
    workflow.output_asset_name ??
    workflow.asset_name ??
    workflow.display_name ??
    workflow.output_asset?.name ??
    workflow.output_asset?.display_name ??
    workflow.result?.output_asset_name ??
    workflow.result?.asset_name ??
    workflow.result?.output_asset?.name ??
    workflow.result?.output_asset?.display_name ??
    null
  );
}

// ─── API Functions ──────────────────────────────────────────────────

/** Backend caps one page of /history/workflows/me at 100. */
const HISTORY_PAGE_LIMIT = 100;
/** Safety stop so a misbehaving backend can't loop forever (100 × 100 = 10k runs). */
const HISTORY_MAX_PAGES = 100;
/** Pages asked for at the same time after the first. */
const HISTORY_PARALLEL_PAGES = 6;

/** A page slower than this is asked for again in small pieces (2026-12-10: one 6.9 MB page took 86 s). */
const HISTORY_SLOW_PAGE_MS = 10_000;
/** Size of those pieces: only the piece with the heavy run stays slow. */
const HISTORY_PIECE = 10;

/** Newest first, as the backend sends them; runs without a date go last. */
function newestFirst(rows: WorkflowSummary[]): WorkflowSummary[] {
  return [...rows].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
}

/**
 * One page of 100. If it has not come back in 10 s, the same 100 runs are asked
 * for as ten pieces of 10, so one heavy run no longer holds back the other 99.
 * Each piece reports as soon as it lands.
 */
async function resilientPage(
  offset: number,
  onRows: (rows: WorkflowSummary[]) => void,
  slowMs: number,
): Promise<WorkflowSummary[]> {
  const whole = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<'slow'>((resolve) => { timer = setTimeout(() => resolve('slow'), slowMs); });
  const wholeRequest = listMyWorkflows(HISTORY_PAGE_LIMIT, offset, whole.signal);
  // Aborted below when it is slow: that rejection is expected, not an error.
  wholeRequest.catch(() => {});
  const first = await Promise.race([wholeRequest, slow]);
  clearTimeout(timer);
  if (first !== 'slow') { onRows(first); return first; }
  whole.abort();
  const pieces = await Promise.all(
    Array.from({ length: HISTORY_PAGE_LIMIT / HISTORY_PIECE }, (_, i) =>
      listMyWorkflows(HISTORY_PIECE, offset + i * HISTORY_PIECE).then((rows) => { onRows(rows); return rows; })),
  );
  return pieces.flat();
}

/**
 * List ALL of the authenticated user's workflows, newest first, by walking
 * the backend's pages until a short page comes back. onProgress gets every run
 * received so far (newest first) each time more arrive, so the page can show
 * them before the slowest page lands.
 */
export async function listAllMyWorkflows(
  onProgress?: (soFar: WorkflowSummary[]) => void,
  slowMs = HISTORY_SLOW_PAGE_MS,
): Promise<WorkflowSummary[]> {
  // Progress sorts what has arrived by date; the final list keeps the backend's page order.
  const got: WorkflowSummary[] = [];
  const add = (rows: WorkflowSummary[]) => { got.push(...rows); onProgress?.(newestFirst(got)); };
  const first = await listMyWorkflows(HISTORY_PAGE_LIMIT, 0);
  add(first);
  const all = [...first];
  if (first.length < HISTORY_PAGE_LIMIT) return all;
  // Later pages are asked for a few at a time, not one after another: an account with 1,700 runs
  // took ~23 s page by page and hit the Generations page's time limit (2026-12-10).
  for (let page = 1; page < HISTORY_MAX_PAGES; page += HISTORY_PARALLEL_PAGES) {
    const pages = Array.from({ length: Math.min(HISTORY_PARALLEL_PAGES, HISTORY_MAX_PAGES - page) }, (_, i) => page + i);
    const batches = await Promise.all(pages.map((p) => resilientPage(p * HISTORY_PAGE_LIMIT, add, slowMs)));
    for (const batch of batches) {
      all.push(...batch);
      if (batch.length < HISTORY_PAGE_LIMIT) return all;
    }
  }
  return all;
}

/**
 * List the authenticated user's workflows.
 * Backend: GET /history/workflows/me?limit=N&offset=M
 */
export async function listMyWorkflows(
  limit = 100,
  offset = 0,
  signal?: AbortSignal,
): Promise<WorkflowSummary[]> {
  const res = await authenticatedFetch(
    `/history/workflows/me?limit=${limit}&offset=${offset}`,
    signal ? { signal } : {},
  );

  if (!res.ok) {
    const text = await res.text();
    console.error('[HistoryAPI] list failed:', res.status, text.substring(0, 200));
    throw new Error(`Failed to list workflows: ${res.status}`);
  }

  const contentType = res.headers.get('content-type');
  if (!contentType?.includes('application/json')) {
    const text = await res.text();
    console.error('[HistoryAPI] Expected JSON, got:', contentType, text.substring(0, 200));
    throw new Error(`API returned non-JSON response (${contentType}). The endpoint may not exist yet.`);
  }

  const data = await res.json();

  // Normalize — backend may return array or { workflows: [...] }
  const raw: any[] = Array.isArray(data) ? data : (data.workflows ?? []);

  const mapped = raw.map((w: any) => {
    const name = w.name ?? '';
    // reference_image_artifacts is the real field name the backend sends
    // (denormalise_payload output — confirmed against
    // temporal-agentic-pipeline's tests/unit/test_workflow_helpers.py).
    // reference_images never matched real data; kept as a defensive fallback
    // only in case an older/alternate response shape used that name instead.
    const referenceImageArtifacts: Array<{ uri?: string; sha256?: string; asset_id?: string }> =Array.isArray(w.input?.reference_image_artifacts)
      ? w.input.reference_image_artifacts
      : Array.isArray(w.input?.reference_images)
        ? w.input.reference_images
        : [];
    const referenceImageCount = typeof w.input?.reference_image_count === 'number'
      ? w.input.reference_image_count
      : referenceImageArtifacts.length || null;
    // The consolidated ring workflow serves both text and image inputs, so its
    // actual input count is the only reliable discriminator when the backend
    // still returns source_type="unknown".
    const sourceType = resolveSourceType(w.source_type, name, referenceImageCount);
    const summaryCredits = [w.credits_spent, w.actual_user_billed, w.actual_cost]
      .map(numericCredits)
      .find((value): value is number => value !== null);
    if (sourceType === 'unknown' && __DEV__) {
      console.warn('[HistoryAPI] unknown source_type for workflow:', { id: w.workflow_id ?? w.id, name, status: w.status, backend_source_type: w.source_type });
    }
    const prompt = typeof w.input?.user_description === 'string' && w.input.user_description.trim()
      ? w.input.user_description.trim()
      : null;
    const referenceImageUrls = referenceImageArtifacts
      .map((artifact) => azureUriToUrl(artifact?.uri))
      .filter((url): url is string => Boolean(url));
    // Stored blobs are content-addressed, so the hash is also in the uri.
    const referenceImageKeys = referenceImageArtifacts
      .flatMap((artifact) => [artifact?.asset_id, artifact?.sha256, artifact?.uri?.match(/[a-f0-9]{64}/i)?.[0]])
      .filter((key): key is string => typeof key === 'string' && key.length > 0);
    return {
      workflow_id: w.workflow_id ?? w.id,
      name,
      status: w.status ?? 'unknown',
      created_at: w.created_at ?? w.started_at ?? '',
      finished_at: w.finished_at ?? null,
      source_type: sourceType,
      // Prefer the backend's already-computed workflow charge. The separate
      // audit request remains the fallback when this summary omits billing.
      credits_spent: summaryCredits,
      mode: w.input?.mode ?? null,
      output_asset_id: extractOutputAssetId(w),
      output_asset_name: extractOutputAssetName(w),
      prompt,
      reference_image_urls: referenceImageUrls,
      reference_image_keys: referenceImageKeys,
      client_flow: ["image", "idea", "inspiration"].includes(w.input?.client_flow) ? w.input.client_flow : null,
      input: w.input && typeof w.input === 'object' && !Array.isArray(w.input) ? w.input : null,
    };
  });
  if (__DEV__) {
    console.log('[HistoryAPI] source_type breakdown:', {
      photo: mapped.filter(w => w.source_type === 'photo').length,
      product_shot: mapped.filter(w => w.source_type === 'product_shot').length,
      text_to_cad: mapped.filter(w => w.source_type === 'text_to_cad').length,
      cad_render: mapped.filter(w => w.source_type === 'cad_render').length,
      image_to_cad: mapped.filter(w => w.source_type === 'image_to_cad').length,
      jewelry_design: mapped.filter(w => w.source_type === 'jewelry_design').length,
      unknown: mapped.filter(w => w.source_type === 'unknown').length,
    });
  }
  return mapped;
}

/**
 * Get full details for a single workflow.
 * Backend: GET /history/workflow/{id}/details
 */
export async function getWorkflowDetails(
  workflowId: string,
): Promise<WorkflowDetail> {
  const res = await authenticatedFetch(
    `/history/workflow/${workflowId}/details`,
  );

  if (!res.ok) {
    const text = await res.text();
    console.error('[HistoryAPI] detail failed:', res.status, text.substring(0, 200));
    throw new Error(`Failed to fetch workflow: ${res.status}`);
  }

  const contentType = res.headers.get('content-type');
  if (!contentType?.includes('application/json')) {
    const text = await res.text();
    console.error('[HistoryAPI] Expected JSON, got:', contentType, text.substring(0, 200));
    throw new Error(`API returned non-JSON response`);
  }

  const raw = await res.json();

  // Dev-only detailed logging
  if (__DEV__) {
    console.debug('[HistoryAPI] detail raw response keys:', Object.keys(raw ?? {}));
    const stepsSource = raw?.data?.steps ?? raw?.workflow?.steps ?? raw?.result?.steps ?? raw?.steps ?? raw?.workflow_steps ?? [];
    console.debug('[HistoryAPI] steps count:', stepsSource.length);
  }

  // Normalize: backend may wrap response in different shapes
  const payload = raw?.data ?? raw?.workflow ?? raw?.result ?? raw;
  return {
    summary: payload?.summary ?? {
      id: payload?.workflow_id ?? payload?.id ?? workflowId,
      name: payload?.name ?? '',
      status: payload?.status ?? 'unknown',
      created_at: payload?.created_at ?? '',
      finished_at: payload?.finished_at ?? null,
    },
    steps: (payload?.steps ?? payload?.workflow_steps ?? []).map((s: any) => ({
      ...s,
      // Normalize output_data → output so extraction helpers always find it
      output: s.output ?? s.output_data ?? {},
    })),
  };
}

// ─── Credit Audit ───────────────────────────────────────────────────

/**
 * Fetch the credit audit for a workflow.
 * Backend: GET /credits/audit/{workflow_id}
 * Uses JWT Bearer auth (no X-API-Key needed from client).
 * Returns total credits spent for this workflow.
 */
export async function fetchWorkflowCreditAudit(
  workflowId: string,
): Promise<number | null> {
  try {
    const res = await authenticatedFetch(
      `/api/credits/audit/${workflowId}`,
    );

    if (!res.ok) {
      if (__DEV__) console.warn('[HistoryAPI] credit audit failed:', res.status, workflowId);
      return null;
    }

    const data = await res.json();
    const credits = extractWorkflowCredits(data);
    if (credits !== null) return credits;

    if (__DEV__) console.warn('[HistoryAPI] credit audit: could not extract cost from response', workflowId, Object.keys(data));
    return null;
  } catch (e) {
    if (__DEV__) console.warn('[HistoryAPI] credit audit error:', workflowId, e);
    return null;
  }
}

function numericCredits(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

/** Normalizes every currently shipped credit-audit response shape. */
/**
 * Reads the post-policy charge from a credit-audit response.
 *
 * Only `actual_user_billed` is correct. Do NOT sum `line_items`: every attempt
 * writes a priced row whether or not it was billed, and the policy suppresses
 * several of them. Failed attempts never bill (user_billable = is_success),
 * and charge_cache_hits, charge_skipped_nodes and charge_duplicate_success are
 * all false, so each of those also writes a priced row that was never charged.
 *
 * Summing therefore overstates the charge. Backend's example: line items total
 * 36 on a run billed 20, and a fully failed run bills 0 while its items still
 * total 36. Summing used to look right only on a clean run with no retries,
 * where the two happen to coincide.
 *
 * If the billed figure is absent we return null and the UI says the cost is
 * unavailable, which is honest, rather than inventing a number from the rows.
 */
export function extractWorkflowCredits(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const data = payload as Record<string, any>;

  // The charge is nested at summary.financials.actual_user_billed. The other
  // wrappers cover shapes shipped by older workflows.
  const wrappers = [
    data,
    data.data,
    data.result,
    data.financials,
    data.summary,
    data.summary?.financials,
  ].filter(
    (value): value is Record<string, any> => Boolean(value && typeof value === 'object' && !Array.isArray(value)),
  );

  for (const record of wrappers) {
    for (const key of ['actual_user_billed', 'total_charged', 'total_cost', 'total']) {
      const value = numericCredits(record[key]);
      if (value !== null) return value;
    }
  }

  return null;
}

// ─── Helpers ────────────────────────────────────────────────────────

/**
 * The one ring CAD workflow, under each of the names it has been served by.
 *
 * All three serve text-only, one-image and multi-image runs alike, so the name
 * alone never says which section a run belongs in - the reference count does.
 *
 * This must be consulted BEFORE the text-to-CAD rules below: `ring_cad_generate`
 * contains both "ring" and "generate", so it would otherwise match the generic
 * text-to-CAD rule and file every photo run in the wrong section.
 */
export function isRingCadWorkflow(name: string): boolean {
  const lower = name.toLowerCase().replace(/-/g, '_');
  return (
    lower.includes('ring_cad_nurbs') ||
    lower.includes('ring_cad_generate') ||
    lower.includes('ring_cad_improve') ||
    lower.includes('jewelry_cad_generate') ||
    lower.includes('jewelry_cad_improve')
  );
}

/** Infer the source type from the workflow name */
export function inferSourceType(name: string): SourceType {
  const lower = name.toLowerCase();

  if (isRingCadWorkflow(name)) return 'image_to_cad';

  // CAD Studio design pictures (design_image_v1). The backend has no
  // source_type for these yet, so the name is the only signal.
  if (lower.startsWith('design_image')) return 'jewelry_design';

  // Text-to-CAD workflows (ring_full_pipeline, ring_generate, text_to_cad, etc.)
  if (
    lower.includes('ring_full_pipeline') ||
    lower.includes('ring_generate') ||
    lower.includes('text_to_cad') ||
    lower.includes('text-to-cad') ||
    lower.includes('ring-generate') ||
    (lower.includes('ring') && lower.includes('pipeline')) ||
    (lower.includes('ring') && lower.includes('generate'))
  )
    return 'text_to_cad';

  // Sketch-to-CAD workflows
  if (lower.includes('sketch')) return 'image_to_cad';

  // CAD render workflows
  if (lower.includes('cad') || lower.includes('render')) return 'cad_render';

  // Product shot workflows
  if (lower.includes('product_shot') || lower.includes('product-shot'))
    return 'product_shot';

  // Post-generation upscales surface as their own photo entries in history.
  if (lower.includes('upscale')) return 'photo';

  // Photo workflows (jewelry photoshoot, masking, flux gen, etc.). Includes
  // model_shot so High Effort model runs and their fixes classify here even when
  // the backend source_type is unrecognized: the generate name carries 'photo'/
  // 'jewelry', but 'fix_model_shot_higher_tier' has neither, so match model_shot.
  if (
    lower.includes('photo') ||
    lower.includes('model_shot') ||
    lower.includes('model-shot') ||
    lower.includes('masking') ||
    lower.includes('flux') ||
    lower.includes('necklace') ||
    lower.includes('earring') ||
    lower.includes('bracelet') ||
    lower.includes('watch') ||
    lower.includes('jewelry') ||
    lower.includes('agentic')
  )
    return 'photo';

  return 'unknown';
}

/**
 * Backend `source_type` enum -> the app's coarser SourceType bucket.
 * The backend distinguishes generate vs fix vs upscale within a family; the UI only
 * cares about the family bucket, so fixes and upscales
 * collapse into their generate family. Unrecognized/future values are intentionally
 * absent here so they fall through to unknown (or the name-parse fallback).
 */
const BACKEND_SOURCE_TYPE_MAP: Record<string, SourceType> = {
  model_shot: 'photo',
  model_fix: 'photo',
  upscale: 'photo',
  product_shot: 'product_shot',
  product_fix: 'product_shot',
  text_to_cad: 'text_to_cad',
  image_to_cad: 'image_to_cad',
  // Backward-compatible API aliases. They are normalized at this boundary and
  // never become the application's canonical source type.
  cad_text: 'text_to_cad',
  cad_sketch: 'image_to_cad',
  cad_render: 'cad_render',
  jewelry_design: 'jewelry_design',
};

/**
 * Resolve a workflow's SourceType, preferring the backend `source_type` field (Step 6
 * of the tool/workflow consolidation) over parsing the workflow name. The name-based
 * inferSourceType is kept ONLY as a fallback for items where the field is absent
 * (older API responses) or the backend itself returned `unknown`/an unrecognized value.
 * This is strictly >= the old name-only behavior: a good backend value wins, otherwise
 * we do exactly what we did before, so nothing that classified before can regress.
 */
export function resolveSourceType(
  rawSourceType: unknown,
  workflowName: string,
  referenceImageCount: number | null = null,
): SourceType {
  const normalizedName = (workflowName ?? '').toLowerCase();
  // High Effort ("higher_tier") runs are classified by their workflow name, which
  // is unambiguous (jewelry_photoshoots_generator_higher_tier -> photo,
  // Product_shot_pipeline_higher_tier -> product_shot, likewise the fixes). Name
  // wins here so these always land in their shot-type section like the normal
  // flows, even if the backend source_type is missing OR mislabeled.
  if (normalizedName.includes('higher_tier')) {
    return inferSourceType(workflowName);
  }
  if (typeof rawSourceType === 'string') {
    const mapped = BACKEND_SOURCE_TYPE_MAP[rawSourceType];
    if (mapped) return mapped;
  }
  // Backend now resolves text_to_cad/image_to_cad server-side for the
  // consolidated CAD workflow (temporal-agentic-pipeline PR #52, confirmed
  // deployed) and always wins above when it returns a recognized value.
  // This only fires for backend's own deliberate "unknown" (payload missing,
  // >5 images, or 0 images with no description) — picks a sensible bucket
  // from the count instead of leaving the workflow in an Unknown section.
  if (isRingCadWorkflow(normalizedName) && referenceImageCount !== null) {
    return referenceImageCount === 0 ? 'text_to_cad' : 'image_to_cad';
  }
  return inferSourceType(workflowName);
}
