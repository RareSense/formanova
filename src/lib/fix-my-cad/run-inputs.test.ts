import { describe, expect, it, vi } from 'vitest';
import { findRunInputs, readRunInputs } from './run-inputs';
import type { WorkflowSummary } from '@/lib/generation-history-api';

const SHA_A = 'aa11bb22cc33dd44ee55ff66aa11bb22cc33dd44ee55ff66aa11bb22cc33dd44';
const SHA_B = 'bb11bb22cc33dd44ee55ff66aa11bb22cc33dd44ee55ff66aa11bb22cc33dd44';

const row = (id: string, input: Record<string, unknown> | null = null): WorkflowSummary => ({
  workflow_id: id, name: 'ring_cad_nurbs_v1', status: 'completed', created_at: '', finished_at: null,
  source_type: 'image_to_cad', input,
});

describe('readRunInputs', () => {
  it('reads the denormalised list shape: artifact proxy uris, user_description, material and weight_target', () => {
    const read = readRunInputs({
      reference_image_artifacts: [
        { type: 'image/png', sha256: SHA_A, uri: `https://api/artifacts/${SHA_A}` },
        { type: 'image/jpeg', uri: `https://api/artifacts/${SHA_B}` },
      ],
      user_description: '  An oval halo, size 7  ',
      material: { alloy: '18K White Gold', density_g_cm3: 15.6, density_source: 'x' },
      weight_target: { grams: 5, tolerance_pct: 10, alloy_id: 'au750_white' },
    });
    expect(read.photos).toEqual([`/api/artifacts/${SHA_A}`, `/api/artifacts/${SHA_B}`]);
    expect(read.prompt).toBe('An oval halo, size 7');
    expect(read.material).toEqual({ alloy: '18K White Gold', density_g_cm3: 15.6, density_source: 'x' });
    expect(read.weightTarget).toEqual({ grams: 5, tolerance_pct: 10, alloy_id: 'au750_white' });
  });

  it('reads azure:// uris, plain strings, a single image_artifact and a { payload } wrapper, without repeats', () => {
    const read = readRunInputs({
      payload: {
        image_artifact: { uri: `azure://cas/hashed/${SHA_A}` },
        reference_image_artifacts: [{ uri: `azure://cas/hashed/${SHA_A}` }, `azure://cas/hashed/${SHA_B}`],
        prompt: 'Thinner band',
      },
    });
    expect(read.photos).toEqual([`/api/artifacts/${SHA_A}`, `/api/artifacts/${SHA_B}`]);
    expect(read.prompt).toBe('Thinner band');
  });

  it('reads the older reference_images key and nested { artifact } entries', () => {
    const read = readRunInputs({ reference_images: [{ artifact: { uri: `azure://cas/hashed/${SHA_B}` } }], description: 'x' });
    expect(read.photos).toEqual([`/api/artifacts/${SHA_B}`]);
    expect(read.prompt).toBe('x');
  });

  it('is empty for no input', () => {
    expect(readRunInputs(null)).toEqual({ photos: [], prompt: null, material: null, weightTarget: null });
  });
});

describe('findRunInputs', () => {
  it('walks past the newest 100 runs to an older root run (the staging bug) and stops once found', async () => {
    const page0 = Array.from({ length: 100 }, (_, i) => row(`new-${i}`));
    const page1 = [row('other'), row('root', { user_description: 'Old ring', reference_image_artifacts: [{ uri: `azure://c/hashed/${SHA_A}` }] })];
    const fetchPage = vi.fn(async (_limit: number, offset: number) => (offset === 0 ? page0 : offset === 100 ? page1 : []));
    const found = await findRunInputs('root', fetchPage);
    expect(found).toMatchObject({ photos: [`/api/artifacts/${SHA_A}`], prompt: 'Old ring' });
    // The first six pages are asked for together.
    expect(fetchPage).toHaveBeenCalledTimes(6);
  });

  it('finds a run 1,700 runs back in a few rounds of six pages, with no 2,000-run limit', async () => {
    const total = 4500;
    const fetchPage = vi.fn(async (limit: number, offset: number) => Array.from(
      { length: Math.max(0, Math.min(limit, total - offset)) },
      (_, k) => row(offset + k === 4321 ? 'deep' : `r-${offset + k}`, offset + k === 4321 ? { user_description: 'Deep ring' } : {}),
    ));
    expect(await findRunInputs('deep', fetchPage)).toMatchObject({ prompt: 'Deep ring' });
    expect(fetchPage).toHaveBeenCalledTimes(48);
    expect(await findRunInputs('missing', fetchPage)).toBeNull();
  });

  it('falls back to the mapped summary fields when the row has no raw input', async () => {
    const r = { ...row('root'), reference_image_urls: [`/api/artifacts/${SHA_A}`], prompt: 'words' };
    const found = await findRunInputs('root', async () => [r]);
    expect(found).toMatchObject({ photos: [`/api/artifacts/${SHA_A}`], prompt: 'words' });
  });

  it('is null when the run is not in the history at all, or there is no run id', async () => {
    expect(await findRunInputs('missing', async () => [row('a')])).toBeNull();
    const fetchPage = vi.fn(async () => [row('a')]);
    expect(await findRunInputs(null, fetchPage)).toBeNull();
    expect(fetchPage).not.toHaveBeenCalled();
  });
});
