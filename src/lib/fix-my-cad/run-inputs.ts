/**
 * What the customer gave the run that made version 1: their pictures, words,
 * metal and weight, read from the run's stored request.
 *
 * Staging bug (2026-12-10): the screen looked only at the newest 100 runs of
 * /history/workflows/me, which lists EVERY run (photoshoots too). An older CAD's
 * first run was past that page, so its inputs never loaded. This walks the pages
 * until the run is found, and reads the request under every key a real run uses.
 */
import { azureUriToUrl } from '@/lib/azure-utils';
import { listMyWorkflows, type WorkflowSummary } from '@/lib/generation-history-api';

export interface RunInputs {
  photos: string[];
  prompt: string | null;
  /** The `material` the run was sent with ({ alloy, density_g_cm3, ... }), as stored. */
  material: unknown;
  /** The `weight_target` the run was sent with ({ grams, tolerance_pct, alloy_id }), as stored. */
  weightTarget: unknown;
}

const PAGE = 100;
/** 20 pages = 2000 runs: far enough back for any CAD the ring list can show. */
const MAX_PAGES = 20;
const PHOTO_KEYS = ['image_artifact', 'reference_image_artifacts', 'reference_images', 'image_artifacts', 'images'];
const PROMPT_KEYS = ['user_description', 'prompt', 'description'];

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** One picture entry: a uri string, or { uri | url }, or { artifact: ... }. */
function pictureUrl(entry: unknown): string {
  if (typeof entry === 'string') return entry.startsWith('data:image/') ? entry : azureUriToUrl(entry);
  const item = record(entry);
  if (!item) return '';
  if (item.artifact) return pictureUrl(item.artifact);
  return pictureUrl(typeof item.uri === 'string' ? item.uri : item.url);
}

export function readRunInputs(input: unknown): RunInputs {
  const outer = record(input) ?? {};
  const root = record(outer.payload) ?? outer;
  const photos: string[] = [];
  for (const key of PHOTO_KEYS) {
    const value = root[key];
    for (const entry of Array.isArray(value) ? value : value ? [value] : []) {
      const url = pictureUrl(entry);
      if (url && !photos.includes(url)) photos.push(url);
    }
  }
  const words = PROMPT_KEYS.map((k) => root[k]).find((v) => typeof v === 'string' && v.trim()) as string | undefined;
  return {
    photos,
    prompt: words?.trim() ?? null,
    material: root.material ?? null,
    weightTarget: root.weight_target ?? null,
  };
}

function fromRow(row: WorkflowSummary): RunInputs {
  const read = readRunInputs(row.input);
  return {
    ...read,
    photos: read.photos.length ? read.photos : row.reference_image_urls ?? [],
    prompt: read.prompt ?? row.prompt ?? null,
  };
}

/** The inputs of one of the user's runs, or null when it is not in their history. */
export async function findRunInputs(
  workflowId: string | null | undefined,
  fetchPage: (limit: number, offset: number) => Promise<WorkflowSummary[]> = listMyWorkflows,
): Promise<RunInputs | null> {
  if (!workflowId) return null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const rows = await fetchPage(PAGE, page * PAGE);
    const row = rows.find((r) => r.workflow_id === workflowId);
    if (row) return fromRow(row);
    if (rows.length < PAGE) return null;
  }
  return null;
}
