import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import {
  CadDownloadUnavailableError,
  CadImproveError,
  canImproveVersion,
  fetchVersionDownloadLink,
  fetchImproveOutcome,
  fetchCadRingBySetId,
  fetchCadRings,
  findRingForWorkflow,
  isImprovementExhausted,
  isLegacyWorkflowRetired,
  latestVersion,
  readImproveResultFailure,
  startImproveFromVersion,
  versionLabel,
  type CadRing,
  type CadRingVersion,
} from './cad-versions-api';

const fetchMock = vi.mocked(authenticatedFetch);

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

// Shaped as GET /cad/rings really answers: source_workflow_id and position
// live on the VERSION, and `label` is the improve verdict, not "V2".
const RING = {
  set_id: 'set_1',
  versions: [
    { asset_id: 'a1', position: 0, source_workflow_id: 'wf_1', improvable: true },
    { asset_id: 'a2', position: 1, source_workflow_id: 'wf_2', improvable: true,
      label: { code: 'looks_better', text: 'Looks better' } },
  ],
};

beforeEach(() => {
  fetchMock.mockReset();
});

describe('latestVersion', () => {
  it('is the highest position, whatever order the list arrives in', () => {
    expect(latestVersion(RING)?.asset_id).toBe('a2');
    const reversed = { ...RING, versions: [...RING.versions].reverse() };
    expect(latestVersion(reversed)?.asset_id).toBe('a2');
  });

  it('is null for a ring with no versions, so no button is offered', () => {
    expect(latestVersion({ set_id: 's', versions: [] })).toBeNull();
  });
});

describe('isImprovementExhausted', () => {
  const base = { asset_id: 'a1', position: 0 };

  it('is true only when the version is not improvable for the exhausted reason', () => {
    expect(isImprovementExhausted({ ...base, improvable: false, improve_unavailable_reason: 'improvement_exhausted' })).toBe(true);
  });

  it('is false for any other reason a version cannot be improved', () => {
    expect(isImprovementExhausted({ ...base, improvable: false, improve_unavailable_reason: 'version_incomplete' })).toBe(false);
    expect(isImprovementExhausted({ ...base, improvable: false })).toBe(false);
  });

  it('is false while the version is still improvable', () => {
    expect(isImprovementExhausted({ ...base, improvable: true, improve_unavailable_reason: null })).toBe(false);
  });

  it('is false with no version on screen', () => {
    expect(isImprovementExhausted(null)).toBe(false);
  });
});

describe('versionLabel', () => {
  it('counts from one: position 0 is the ring the user first made', () => {
    expect(versionLabel({ asset_id: 'a1', position: 0 })).toBe('V1');
    expect(versionLabel({ asset_id: 'a2', position: 2 })).toBe('V3');
  });
});

describe('fetchCadRings', () => {
  it("rewrites the vault's auth-gated links to the app's own proxy", async () => {
    const sha = 'b'.repeat(64);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {
      items: [{
        set_id: 's',
        versions: [{
          asset_id: 'a1', position: 0,
          thumbnail_url: `https://api.example.com/artifacts/${sha}`,
          glb_url: `https://api.example.com/artifacts/${sha}.glb`,
        }],
      }],
    }));
    const [ring] = await fetchCadRings();
    // An <img> cannot send the caller's token, so an absolute API link renders
    // as a broken image; the same-origin proxy is what the rest of the app uses.
    expect(ring.versions[0].thumbnail_url).toBe(`/api/artifacts/${sha}`);
    expect(ring.versions[0].glb_url).toBe(`/api/artifacts/${sha}`);
  });

  it('keeps the metal volume and weight target the vault sends on a version', async () => {
    const weight_target = { grams: 28, tolerance_pct: 5, alloy_id: 'au14y' };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {
      items: [{ set_id: 's', versions: [{ asset_id: 'a1', position: 0, metal_volume_mm3: 2192.4, weight_target }] }],
    }));
    const [ring] = await fetchCadRings();
    expect(ring.versions[0].metal_volume_mm3).toBe(2192.4);
    expect(ring.versions[0].weight_target).toEqual(weight_target);
  });

  it('asks for page 0: paging starts there, so page 1 would skip the newest', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [RING] }));
    await fetchCadRings();
    expect(String(fetchMock.mock.calls[0][0])).toContain('page=0');
  });
});

describe('findRingForWorkflow', () => {
  it('matches the run against the VERSION it produced, not the ring', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [RING] }));
    expect((await findRingForWorkflow('wf_2', { attempts: 1 }))?.set_id).toBe('set_1');
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [RING] }));
    expect((await findRingForWorkflow('wf_1', { attempts: 1 }))?.set_id).toBe('set_1');
  });

  it('does not claim a ring for an unrelated run', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [RING] }));
    expect(await findRingForWorkflow('wf_other', { attempts: 1 })).toBeNull();
  });

  it('falls back to the version whose GLB is on screen, for a hand-replaced delivery', async () => {
    const replaced = {
      set_id: 'set_r',
      versions: [{ asset_id: 'a_del', position: 0, source_workflow_id: 'wf_admin', glb_url: '/api/artifacts/del' }],
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [replaced] }));
    expect((await findRingForWorkflow('wf_user', { attempts: 1, glbUrl: '/api/artifacts/del' }))?.set_id).toBe('set_r');
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [replaced] }));
    expect(await findRingForWorkflow('wf_user', { attempts: 1 })).toBeNull();
  });

  it('prefers the version the run produced over a GLB match', async () => {
    const byGlb = { set_id: 'set_glb', versions: [{ asset_id: 'x', position: 0, source_workflow_id: 'wf_x', glb_url: '/g' }] };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [byGlb, RING] }));
    expect((await findRingForWorkflow('wf_1', { attempts: 1, glbUrl: '/g' }))?.set_id).toBe('set_1');
  });

  it('retries: the version row is written after /status turns terminal', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { items: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { items: [RING] }));
    const ring = await findRingForWorkflow('wf_1', { attempts: 2, delayMs: 0 });
    expect(ring?.set_id).toBe('set_1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up rather than reporting a ring that never arrived', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { items: [] }));
    expect(await findRingForWorkflow('wf_1', { attempts: 2, delayMs: 0 })).toBeNull();
  });
});

describe('startImproveFromVersion', () => {
  it('returns the started run', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(202, { workflow_id: 'wf_2' }));
    expect((await startImproveFromVersion('a2')).workflow_id).toBe('wf_2');
  });

  it('tells "already improving" apart from "cannot be improved"', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(409, { detail: { reason_code: 'improve_already_running' }, workflow_id: 'wf_9' }),
    );
    await expect(startImproveFromVersion('a2')).rejects.toMatchObject({
      failure: 'already_running',
      runningWorkflowId: 'wf_9',
    });

    fetchMock.mockResolvedValueOnce(jsonResponse(409, { detail: 'version_not_improvable' }));
    await expect(startImproveFromVersion('a2')).rejects.toMatchObject({ failure: 'not_improvable' });
  });

  it('reports too few credits as its own case', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(402, { detail: 'Not enough credits' }));
    await expect(startImproveFromVersion('a2')).rejects.toBeInstanceOf(CadImproveError);
  });
});

describe('startImproveFromVersion with notes', () => {
  const fix = { schema: 1 as const, changes: [{ text: 'thinner band', source: 'words' as const }] };

  it('sends no body and no header without notes, exactly as before', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(202, { workflow_id: 'wf_2' }));
    await startImproveFromVersion('a2');
    const init = fetchMock.mock.calls.at(-1)![1];
    expect(init).toEqual({ method: 'POST' });
  });

  it('sends the notes as JSON under fix_request', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(202, { workflow_id: 'wf_2' }));
    await startImproveFromVersion('a2', fix);
    const init = fetchMock.mock.calls.at(-1)![1];
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({ fix_request: fix });
  });

  it('names the refusal when the team cannot read notes for this run', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(409, { detail: { code: 'fix_notes_unavailable' } }));
    await expect(startImproveFromVersion('a2', fix)).rejects.toMatchObject({ failure: 'notes_unavailable' });
  });

  it.each([[422, 'fix_request_invalid'], [422, 'fix_request_asset_not_found'], [413, 'fix_request_too_large']])(
    'names a refused request (%s %s)', async (status, code) => {
      fetchMock.mockResolvedValueOnce(jsonResponse(status, { detail: { code } }));
      await expect(startImproveFromVersion('a2', fix)).rejects.toMatchObject({ failure: 'notes_invalid', reasonCode: code });
    });
});

describe('fetchImproveOutcome', () => {
  it('reports the refunded press so the UI can say so plainly', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(404, { detail: { message: 'Nothing needed fixing.', reason_code: 'nothing_to_fix' } }),
    );
    expect((await fetchImproveOutcome('wf_2'))?.failure).toBe('no_new_version');
  });

  it('is null for a run that succeeded, and for an ordinary failure', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { glb_artifact: {} }));
    expect(await fetchImproveOutcome('wf_2')).toBeNull();

    fetchMock.mockResolvedValueOnce(jsonResponse(500, { detail: 'boom' }));
    expect(await fetchImproveOutcome('wf_2')).toBeNull();
  });

  it('is null when the call itself fails, so the generic message still shows', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await fetchImproveOutcome('wf_2')).toBeNull();
  });
});

describe('readImproveResultFailure', () => {
  it('reads the structured 404 as a refunded press, not an error', () => {
    const failure = readImproveResultFailure(404, {
      detail: { message: 'Nothing needed fixing.', reason_code: 'nothing_to_fix', reason: 'no findings' },
    });
    expect(failure?.failure).toBe('no_new_version');
    expect(failure?.message).toBe('Nothing needed fixing.');
  });

  it('leaves an ordinary 404 alone: its detail is a plain string', () => {
    expect(readImproveResultFailure(404, { detail: 'not found' })).toBeNull();
  });

  it('ignores every other status', () => {
    expect(readImproveResultFailure(500, { detail: { message: 'boom' } })).toBeNull();
  });
});

describe('jewelry families', () => {
  it('history reads GET /api/cad/models', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [RING] }));
    await fetchCadRings();
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/cad/models?');
  });

  it('prices Improve under the workflow the server will actually run', async () => {
    const { improveWorkflowFor } = await import('./cad-versions-api');
    expect(improveWorkflowFor({ ...RING, family: 'jewelry', jewelry_type: 'necklace' } as CadRing)).toBe('jewelry_cad_improve');
    expect(improveWorkflowFor({ ...RING, family: 'ring', jewelry_type: null } as CadRing)).toBe('ring_cad_improve');
    // Old records without a family are ring output (GraphFlow's LEGACY_FAMILY).
    expect(improveWorkflowFor(RING as CadRing)).toBe('ring_cad_improve');
    expect(improveWorkflowFor(null)).toBe('ring_cad_improve');
  });
});

describe('canImproveVersion', () => {
  it('allows Improve only when the backend says improvable is exactly true', () => {
    expect(canImproveVersion({ improvable: true })).toBe(true);
    expect(canImproveVersion({ improvable: false, improve_unavailable_reason: 'legacy_workflow_retired' } as CadRingVersion)).toBe(false);
    // A missing flag is not permission: GraphFlow shows IMPROVE only on true.
    expect(canImproveVersion({})).toBe(false);
    expect(canImproveVersion(null)).toBe(false);
  });
});

describe('fetchImproveOutcome time limit', () => {
  it('gives up when /result does not answer in time, like any unreadable outcome', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
        (init as RequestInit | undefined)?.signal?.addEventListener('abort', () => {
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      }));
      const pending = fetchImproveOutcome('wf_slow', { timeoutMs: 1000 });
      await vi.advanceTimersByTimeAsync(1000);
      expect(await pending).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('passes an abort signal so the wait can be cut short', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await fetchImproveOutcome('wf_2');
    const init = fetchMock.mock.calls[0][1] as RequestInit | undefined;
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('fetchCadRingBySetId', () => {
  it('reloads the one ring by set_id, with its fresh improvable flags', async () => {
    const refreshed = {
      ...RING,
      versions: [RING.versions[0], { ...RING.versions[1], improvable: false,
        improve_unavailable_reason: 'improvement_exhausted' }],
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [{ set_id: 'other', versions: [] }, refreshed] }));
    const ring = await fetchCadRingBySetId('set_1');
    expect(ring?.versions[1]).toMatchObject({ improvable: false, improve_unavailable_reason: 'improvement_exhausted' });
  });

  it('is null when the ring is not listed or the list cannot be read', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [] }));
    expect(await fetchCadRingBySetId('set_1')).toBeNull();
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    expect(await fetchCadRingBySetId('set_1')).toBeNull();
  });
});

describe('isLegacyWorkflowRetired', () => {
  const base = { asset_id: 'a', position: 0 } as never;
  it('is true only for a version the backend marked legacy_workflow_retired', () => {
    expect(isLegacyWorkflowRetired({ ...(base as object), improvable: false, improve_unavailable_reason: 'legacy_workflow_retired' } as never)).toBe(true);
  });
  it('is false for an improvable version, other reasons, and nothing', () => {
    expect(isLegacyWorkflowRetired({ ...(base as object), improvable: true, improve_unavailable_reason: null } as never)).toBe(false);
    expect(isLegacyWorkflowRetired({ ...(base as object), improvable: false, improve_unavailable_reason: 'improvement_exhausted' } as never)).toBe(false);
    expect(isLegacyWorkflowRetired(null)).toBe(false);
  });
  it('is not mistaken for an exhausted version', () => {
    expect(isImprovementExhausted({ ...(base as object), improvable: false, improve_unavailable_reason: 'legacy_workflow_retired' } as never)).toBe(false);
  });
});

describe('fetchVersionDownloadLink', () => {
  it('asks for a fresh link to one kind of a version and returns it', async () => {
    const link = { url: 'https://blob.example/x.stl?sig=1', expires_at: '2026-10-25T12:00:00Z', filename: 'ring.stl' };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, link));

    await expect(fetchVersionDownloadLink('asset_9', 'casting_stl')).resolves.toEqual(link);
    expect(fetchMock).toHaveBeenCalledWith('/api/cad/versions/asset_9/downloads/casting_stl');
  });

  it('throws a typed error on 404, so the caller can say the file is not available', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { detail: 'not found' }));
    await expect(fetchVersionDownloadLink('asset_9', 'stones')).rejects.toBeInstanceOf(CadDownloadUnavailableError);
  });

  it('throws a plain error for any other failure', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    const error = await fetchVersionDownloadLink('asset_9', 'stl').catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(CadDownloadUnavailableError);
  });
});
