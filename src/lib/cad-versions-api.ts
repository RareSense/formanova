/**
 * cad-versions-api.ts
 *
 * The ring vault: a ring's versions, and starting an improve on one.
 *
 *   GET  /api/cad/models                       -> one entry per model, versions nested
 *                                                 (/api/cad/rings is the older, identical path)
 *   POST /api/cad/versions/{asset_id}/improve  -> 202, starts ring_cad_improve
 *   GET  /api/cad/versions/{asset_id}/downloads/{kind}
 *                                              -> 200 { url, expires_at, filename }, 404
 *
 * Two things backend confirmed (2026-09-18) shape this module:
 *
 * 1. A run is reported complete by /status BEFORE its version row is written,
 *    so a ring looked up the instant /status turns terminal can legitimately
 *    be missing. /result/{id} waits for that write, so after it returns the
 *    ring is guaranteed to be listed. findRingForWorkflow still retries, since
 *    the caller may have reached it by another route.
 *
 * 2. Improve is started by the backend, never by a /run call from here: the
 *    one-improve-per-ring rule lives on its endpoint, and a client-initiated
 *    start is refused.
 */
import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { azureUriToUrl } from '@/lib/azure-utils';
import { blockIfCadDown, CadServiceDownError } from '@/lib/cad-service-status';

/** How the backend labels an improve outcome, e.g. "Looks better". */
export interface CadVersionLabel {
  code: string;
  text: string;
}

/** A file kind GET /api/cad/models lists on a version once that file is complete. */
export type CadDownloadKind = 'threedm' | 'stl' | 'step' | 'casting_stl' | 'stones' | 'spec_sheet';

export interface CadVersionDownload {
  kind: CadDownloadKind;
  filename: string;
  bytes: number;
}

export interface CadRingVersion {
  asset_id: string;
  /** 0 is the original from generate; the button reads "Improve from V{position+1}". */
  position: number;
  name?: string | null;
  /** The run that produced THIS version. It lives on the version, not the ring. */
  source_workflow_id?: string | null;
  /** The before-and-after verdict of an improve press; absent on version 0. */
  label?: CadVersionLabel | null;
  /** The version this one was improved from; absent on the first version. */
  improved_from_asset_id?: string | null;
  glb_url?: string | null;
  thumbnail_url?: string | null;
  threedm_url?: string | null;
  /**
   * A mesh-only 3DM made from the GLB, for generic 3DM viewers. Not the
   * editable NURBS file: offered only as an extra download, never shown in the
   * viewer (it drops the GLB materials the viewer uses to find the gems) and
   * never used in place of threedm_url. Null on versions before 2026-09-29.
   */
  viewer_threedm_url?: string | null;
  /** False when this version cannot be improved; the button stays hidden. */
  improvable?: boolean;
  /** Why improvable is false (e.g. legacy_workflow_retired); null when it is true. */
  improve_unavailable_reason?: string | null;
  created_at?: string | null;
  /** The version's complete files. Absent on older backends; only listed kinds can be fetched. */
  downloads?: CadVersionDownload[];
  /**
   * A short note left with this version's result (plain text, line breaks kept); null or absent
   * when there is none. Show it as text, never as HTML.
   */
  user_note?: string | null;
  /** Open Review required flags on the version's spec sheet (kind 'spec_sheet'); absent when there is none. */
  spec_sheet_open_flags?: number | null;
  /**
   * Volume of this version's fused metal casting body, mm³ (gems excluded): the
   * one measured input to its weight. Null or absent until the backend stores
   * it. Untrusted: read it through pickWeightSource, never directly.
   */
  metal_volume_mm3?: number | null;
  /** The toolkit's casting-check flags for that volume, e.g. ["thin_walls"]; [] or null when none. */
  metal_volume_flags?: string[] | null;
  /** The target weight the request was made with, stored on the version; absent when none was set. */
  weight_target?: { grams?: number; tolerance_pct?: number; alloy_id?: string | null } | null;
  /**
   * How many casting bodies (metals) the version has; above 1 it is two-tone.
   * Proposed field, not yet sent by the backend: absent reads as one metal.
   */
  metal_body_count?: number | null;
}

export interface CadRing {
  set_id: string;
  name?: string | null;
  /** Ordered by position; the last entry is the newest version. */
  versions: CadRingVersion[];
  improve_running?: boolean;
  running_improve_workflow_id?: string | null;
  /** Which workflow family made this model; null/absent on old ring records. */
  family?: 'ring' | 'jewelry' | null;
  jewelry_type?: 'ring' | 'necklace' | 'bracelet' | 'earring' | 'other' | null;
}

/**
 * The Improve workflow the server will run for this model, so the credit gate
 * quotes the right price. The server picks it from the model's family; a
 * record without one is ring output (GraphFlow's LEGACY_FAMILY).
 */
export function improveWorkflowFor(ring: Pick<CadRing, 'family'> | null | undefined): string {
  return ring?.family === 'jewelry' ? 'jewelry_cad_improve' : 'ring_cad_improve';
}

/**
 * Whether Improve may be pressed on this version. Only an explicit true
 * counts: GraphFlow shows IMPROVE only when improvable is true, and a missing
 * flag is not permission. The server refuses the press either way.
 */
export function canImproveVersion(version: Pick<CadRingVersion, 'improvable'> | null | undefined): boolean {
  return version?.improvable === true;
}

/**
 * A paid review of this exact version found nothing more to fix, so GraphFlow
 * refuses further presses on it. The greyed button then says so instead of
 * still offering "Improve from Vn".
 */
export const IMPROVEMENT_EXHAUSTED = 'improvement_exhausted';

export function isImprovementExhausted(
  version: Pick<CadRingVersion, 'improvable' | 'improve_unavailable_reason'> | null | undefined,
): boolean {
  return version?.improvable === false && version.improve_unavailable_reason === IMPROVEMENT_EXHAUSTED;
}

/**
 * The model was made by the old ring workflow, which is switched off, so the
 * backend marks it not improvable with this reason. It stays viewable and
 * downloadable; the greyed button says why instead of offering "Improve".
 */
export const LEGACY_WORKFLOW_RETIRED = 'legacy_workflow_retired';

export function isLegacyWorkflowRetired(
  version: Pick<CadRingVersion, 'improvable' | 'improve_unavailable_reason'> | null | undefined,
): boolean {
  return version?.improvable === false && version.improve_unavailable_reason === LEGACY_WORKFLOW_RETIRED;
}

/** Data Generation History already has and can paint before Studio refetches it. */
export interface CadRestoreSeed {
  ring: CadRing;
  selectedVersionId?: string | null;
  referenceImageUrls?: string[];
  prompt?: string | null;
}

/**
 * Why a press produced no new version, or could not start.
 *
 * `no_new_version` is not a failure to apologise for: the run ended on purpose
 * and the credits are already back. It arrives as a 404 whose body carries a
 * reason code and a sentence written for the user, which is the one case where
 * a 404 from /result is normal rather than an error.
 */
export type CadImproveFailure =
  | 'no_new_version'
  | 'already_running'
  | 'not_improvable'
  | 'version_not_found'
  | 'improve_unavailable'
  /** The team cannot read notes for this run: nothing was held or charged. */
  | 'notes_unavailable'
  /** The server refused the notes (too big, malformed, or a picture that is not yours). */
  | 'notes_invalid'
  | 'insufficient_credits'
  | 'unknown';

export class CadImproveError extends Error {
  readonly failure: CadImproveFailure;
  /** The backend's own short code, when it sent one. */
  readonly reasonCode?: string;
  /** The workflow already improving this ring, on `already_running`. */
  readonly runningWorkflowId?: string | null;

  constructor(
    failure: CadImproveFailure,
    message: string,
    options: { reasonCode?: string; runningWorkflowId?: string | null } = {},
  ) {
    super(message);
    this.name = 'CadImproveError';
    this.failure = failure;
    this.reasonCode = options.reasonCode;
    this.runningWorkflowId = options.runningWorkflowId ?? null;
  }
}

export interface CadImproveStarted {
  workflow_id: string;
  status_url?: string;
  result_url?: string;
  projected_cost?: number;
  authorized_budget?: number;
  /** True when an admin starts and reviews this run before the user gets it. */
  supervised?: boolean;
}

/** How long a failed run's outcome is waited for before generic copy is shown. */
export const IMPROVE_OUTCOME_TIMEOUT_MS = 20_000;

/** Page size the vault endpoint accepts; larger values are rejected. */
const MAX_PAGE_SIZE = 50;

/** Paging starts at 0 there, so asking for page 1 skips the newest rings. */
export async function fetchCadRings(page = 0, pageSize = MAX_PAGE_SIZE): Promise<CadRing[]> {
  const size = Math.min(pageSize, MAX_PAGE_SIZE);
  const response = await authenticatedFetch(`/api/cad/models?page=${page}&page_size=${size}`);
  if (!response.ok) {
    // An empty vault and an unreachable one must not look the same to a caller
    // deciding whether to show an Improve button.
    throw new Error(`Could not load your rings (${response.status})`);
  }
  const body = await response.json();
  const items = Array.isArray(body) ? body : body?.items;
  return Array.isArray(items) ? (items as CadRing[]).map(withSameOriginFiles) : [];
}

/**
 * Rewrites a version's file links to this app's own artifact proxy.
 *
 * The vault returns absolute links on the API host, and those are auth-gated:
 * an <img> cannot send the caller's token, so every thumbnail rendered as a
 * broken image. Each link is content-addressed, so the shared resolver finds
 * the digest and returns the same-origin `/api/artifacts/<sha>` form that the
 * rest of the app already uses for exactly this reason.
 */
function withSameOriginFiles(ring: CadRing): CadRing {
  const proxied = (url?: string | null) => (url ? azureUriToUrl(url) || url : url ?? null);
  return {
    ...ring,
    versions: (ring.versions ?? []).map((version) => ({
      ...version,
      thumbnail_url: proxied(version.thumbnail_url),
      glb_url: proxied(version.glb_url),
      threedm_url: proxied(version.threedm_url),
    })),
  };
}

/** The newest version of a ring, which is the one an Improve press starts from. */
export function latestVersion(ring: CadRing): CadRingVersion | null {
  if (!ring.versions?.length) return null;
  // Highest position wins rather than array order: the button must never offer
  // to improve from anything but the newest version.
  return ring.versions.reduce((newest, v) => ((v.position ?? 0) >= (newest.position ?? 0) ? v : newest));
}

/** What the button says: version 0 is V1, so a press reads "Improve from V1". */
export function versionLabel(version: CadRingVersion): string {
  return `V${(version.position ?? 0) + 1}`;
}

/**
 * The ring a run produced, or null when it never appears.
 *
 * Call this after /result/{id} has returned, where one attempt is enough. The
 * retries cover the caller who got here straight from /status, where the
 * version row may still be moments away.
 *
 * `glbUrl` is the model on screen. A hand-replaced delivery's version carries
 * the replacing run's id, so when no version names this run, the version whose
 * GLB is the one on screen is the ring. The run's own version always wins.
 */
export async function findRingForWorkflow(
  workflowId: string,
  { attempts = 4, delayMs = 750, glbUrl }: { attempts?: number; delayMs?: number; glbUrl?: string | null } = {},
): Promise<CadRing | null> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    let rings: CadRing[];
    try {
      rings = await fetchCadRings();
    } catch {
      continue; // A transient failure should not end the search early.
    }
    // source_workflow_id belongs to the VERSION a run produced, not to the ring.
    const match = rings.find((ring) =>
      (ring.versions ?? []).some((version) => version.source_workflow_id === workflowId));
    if (match) return match;
    const byGlb = glbUrl
      ? rings.find((ring) => (ring.versions ?? []).some((version) => version.glb_url === glbUrl))
      : undefined;
    if (byGlb) return byGlb;
  }
  return null;
}

/**
 * One ring re-read from the list by its set_id, or null.
 *
 * After a failed or refused press the version's improvable flag may have
 * changed on the backend (a "Can't be improved" mark is written just after the
 * run fails), so the ring on screen must be refreshed from the list. A ring
 * being improved is a recent one, so the first page is enough.
 */
export async function fetchCadRingBySetId(setId: string): Promise<CadRing | null> {
  try {
    const rings = await fetchCadRings();
    return rings.find((ring) => ring.set_id === setId) ?? null;
  } catch {
    return null;
  }
}

/** The version has no such file (404): nothing to retry. */
export class CadDownloadUnavailableError extends Error {
  constructor(message = 'That file is not available for this model.') {
    super(message);
    this.name = 'CadDownloadUnavailableError';
  }
}

export interface CadDownloadLink {
  url: string;
  expires_at: string;
  filename: string;
}

/**
 * A fresh, short-lived link to one of a version's files. Asked for on every
 * press and never kept: the link expires, and it already makes the browser
 * save the file under `filename`.
 */
export async function fetchVersionDownloadLink(assetId: string, kind: CadDownloadKind): Promise<CadDownloadLink> {
  const response = await authenticatedFetch(
    `/api/cad/versions/${encodeURIComponent(assetId)}/downloads/${encodeURIComponent(kind)}`,
  );
  if (response.status === 404) throw new CadDownloadUnavailableError();
  if (!response.ok) throw new Error(`Could not get the download link (${response.status})`);
  return (await response.json()) as CadDownloadLink;
}

/**
 * The customer's notes for the team, as the improve route takes them. Pictures
 * are asset ids only; the server checks they are the caller's own.
 */
export interface FixRequestBody {
  schema: 1;
  changes: { text: string; source: 'view' | 'photo' | 'words'; marked_asset_id?: string }[];
  images?: { asset_id: string; comment: string }[];
  edited_request?: { words?: string; size?: string; metal?: string; weight?: string };
  notes?: string;
  call_session_id?: string;
}

/**
 * Starts one repair pass on a version. The backend builds the payload; the
 * optional notes ride along as `fix_request`. Without notes nothing changes:
 * no body, no header.
 */
export async function startImproveFromVersion(assetId: string, fixRequest?: FixRequestBody): Promise<CadImproveStarted> {
  if (blockIfCadDown()) throw new CadServiceDownError();
  const response = await authenticatedFetch(
    `/api/cad/versions/${assetId}/improve`,
    fixRequest
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fix_request: fixRequest }) }
      : { method: 'POST' },
  );
  if (response.ok) return (await response.json()) as CadImproveStarted;

  const body = await response.json().catch(() => null);
  const detail = (body as { detail?: unknown } | null)?.detail;
  const asObject = detail && typeof detail === 'object' ? (detail as Record<string, unknown>) : null;
  const code = String(asObject?.reason_code ?? asObject?.code ?? (typeof detail === 'string' ? detail : '') ?? '');
  const message = String(asObject?.message ?? (typeof detail === 'string' ? detail : '') ?? '');

  if (code === 'fix_notes_unavailable') {
    throw new CadImproveError('notes_unavailable', 'Your changes cannot be sent for this design yet.', { reasonCode: code });
  }
  if (code.startsWith('fix_request_')) {
    throw new CadImproveError('notes_invalid', 'Your changes could not be accepted as written.', { reasonCode: code });
  }
  if (response.status === 402) {
    throw new CadImproveError('insufficient_credits', message || 'You do not have enough credits for this.');
  }
  if (response.status === 409) {
    const running = code.includes('already_running') || message.includes('already_running');
    throw new CadImproveError(
      running ? 'already_running' : 'not_improvable',
      message || (running ? 'This ring is already being improved.' : 'This version cannot be improved.'),
      { reasonCode: code, runningWorkflowId: (body as { workflow_id?: string } | null)?.workflow_id ?? null },
    );
  }
  if (response.status === 404) {
    const unavailable = code.includes('improve_unavailable') || message.includes('improve_unavailable');
    throw new CadImproveError(
      unavailable ? 'improve_unavailable' : 'version_not_found',
      message || 'That version is no longer available.',
      { reasonCode: code },
    );
  }
  throw new CadImproveError('unknown', message || `Could not start the improvement (${response.status})`);
}

/**
 * Reads the outcome of a finished improve run from its /result response.
 *
 * A press that saved nothing comes back as 404 with `{message, reason_code,
 * reason}`. Everything else keeps a plain string detail, so the two are told
 * apart by the shape of the body rather than by the status alone.
 */
export async function fetchImproveOutcome(
  workflowId: string,
  { timeoutMs = IMPROVE_OUTCOME_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<CadImproveError | null> {
  // /result answers only after the backend's shutdown bookkeeping, which is
  // normally seconds but can run longer while it retries. The failed run must
  // not stay on screen as running meanwhile, so the wait is bounded.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await authenticatedFetch(`/api/result/${workflowId}`, { signal: controller.signal });
    if (response.ok) return null;
    return readImproveResultFailure(response.status, await response.json().catch(() => null));
  } catch {
    // A press whose outcome cannot be read is reported as an ordinary failure
    // by the caller, which is the safer of the two stories to tell.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function readImproveResultFailure(status: number, body: unknown): CadImproveError | null {
  if (status !== 404) return null;
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (!detail || typeof detail !== 'object') return null;
  const record = detail as Record<string, unknown>;
  const message = typeof record.message === 'string' ? record.message : '';
  const reason = typeof record.reason === 'string' ? record.reason : '';
  return new CadImproveError('no_new_version', message || reason || 'Nothing needed fixing this time.', {
    reasonCode: typeof record.reason_code === 'string' ? record.reason_code : undefined,
  });
}
