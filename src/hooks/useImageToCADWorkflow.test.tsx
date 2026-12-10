import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const checkCredits = vi.fn();
vi.mock('@/hooks/use-credit-preflight', () => ({ useCreditPreflight: () => ({ checkCredits }) }));
const generationsState = vi.hoisted(() => ({ generations: [] as unknown[] }));
const trackCadGenerationMock = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/GenerationsContext', () => ({
  useGenerations: () => ({ generations: generationsState.generations, trackCadGeneration: trackCadGenerationMock }),
}));
vi.mock('@/lib/authenticated-fetch', () => ({
  authenticatedFetch: vi.fn(),
  AuthExpiredError: class AuthExpiredError extends Error {},
}));
const buildReferenceInputs = vi.hoisted(() => vi.fn(async (_files: File[]) => [] as unknown[]));
vi.mock('@/lib/cad-reference-upload', () => ({ buildReferenceInputs }));
vi.mock('@/lib/posthog-events', () => ({
  trackPaywallHit: vi.fn(),
  trackCadGenerationStarted: vi.fn(),
  trackCadGenerationFailed: vi.fn(),
  trackCadImproveRequested: vi.fn(),
  trackCadResultRestored: vi.fn(),
}));
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError, success: vi.fn(), info: vi.fn() } }));

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { useImageToCADWorkflow } from '@/hooks/useImageToCADWorkflow';

const mockFetch = vi.mocked(authenticatedFetch);
const startCalls = () => mockFetch.mock.calls.filter(([url]) => String(url).startsWith('/api/run/state/'));

function renderWorkflow() {
  return renderHook(() => useImageToCADWorkflow({
    model: 'test',
    prompt: 'an oval bangle',
    referenceImages: [],
    cadRoute: '/text-to-cad',
    onWorkspaceActivate: vi.fn(),
  }));
}

describe('useImageToCADWorkflow start', () => {
  beforeEach(() => {
    checkCredits.mockReset();
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ workflow_id: 'state-1' }) } as Response);
  });

  it('starts one run when Generate is pressed again while the credit check is still answering', async () => {
    // A slow credit check is exactly when a second press used to start (and charge) a second run.
    let answer: (approved: boolean) => void = () => {};
    checkCredits.mockReturnValue(new Promise<boolean>((resolve) => { answer = resolve; }));
    const { result } = renderWorkflow();

    let first: Promise<boolean>, second: Promise<boolean>;
    await act(async () => {
      first = result.current.simulateGeneration();
      second = result.current.simulateGeneration();
    });
    await act(async () => {
      answer(true);
      await Promise.all([first, second]);
    });

    expect(checkCredits).toHaveBeenCalledTimes(1);
    expect(startCalls()).toHaveLength(1);
  });

  it('lets the next press through after a declined credit check, so the button never sticks', async () => {
    checkCredits.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { result } = renderWorkflow();

    await act(async () => { await result.current.simulateGeneration(); });
    expect(startCalls()).toHaveLength(0);

    await act(async () => { await result.current.simulateGeneration(); });
    expect(checkCredits).toHaveBeenCalledTimes(2);
    expect(startCalls()).toHaveLength(1);
  });

  it('a failed credit check is reported and resolves false instead of rejecting silently', async () => {
    toastError.mockReset();
    checkCredits.mockRejectedValueOnce(new Error('Balance fetch failed (500)'));
    const { result } = renderWorkflow();
    let started: boolean | undefined;
    await act(async () => { started = await result.current.simulateGeneration(); });
    expect(started).toBe(false);
    expect(toastError).toHaveBeenCalledWith("We couldn't check your credits. Please try again.");
    expect(startCalls()).toHaveLength(0);
    expect(result.current.isStarting).toBe(false);
  });

  it('is Starting from the press until the start settles', async () => {
    let answer: (approved: boolean) => void = () => {};
    checkCredits.mockReturnValue(new Promise<boolean>((resolve) => { answer = resolve; }));
    const { result } = renderWorkflow();
    let run: Promise<boolean> = Promise.resolve(false);
    act(() => { run = result.current.simulateGeneration(); });
    expect(result.current.isStarting).toBe(true);
    await act(async () => { answer(true); await run; });
    expect(result.current.isStarting).toBe(false);
    expect(startCalls()).toHaveLength(1);
  });

  it('sends the pictures handed to it (the approved design), not the stale reference set', async () => {
    checkCredits.mockResolvedValue(true);
    buildReferenceInputs.mockClear();
    const { result } = renderWorkflow(); // referenceImages: []
    const design = new File(['x'], 'edited-design.png', { type: 'image/png' });
    let started: boolean | undefined;
    await act(async () => { started = await result.current.simulateGeneration([design]); });
    expect(started).toBe(true);
    expect(buildReferenceInputs).toHaveBeenCalledWith([design]);
    expect(startCalls()).toHaveLength(1);
  });

  it('ignores a click event passed as the argument', async () => {
    checkCredits.mockResolvedValue(true);
    buildReferenceInputs.mockClear();
    const { result } = renderWorkflow();
    await act(async () => { await result.current.simulateGeneration({ type: 'click' } as unknown); });
    expect(buildReferenceInputs).toHaveBeenCalledWith([]);
  });
});

describe('useImageToCADWorkflow viewing copy', () => {
  const ring = {
    set_id: 'set-1',
    versions: [
      { asset_id: 'v1', position: 0, glb_url: '/v1.glb', viewer_threedm_url: '/v1.viewer.3dm' },
      { asset_id: 'v2', position: 1, glb_url: '/v2.glb', viewer_threedm_url: '/v2.viewer.3dm' },
    ],
  };

  beforeEach(() => {
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response);
  });

  it('follows the version on screen', async () => {
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('state-v2', '/v2.glb', { ring, selectedVersionId: 'v2' });
    });
    expect(result.current.viewerThreedmUrl).toBe('/v2.viewer.3dm');

    act(() => result.current.selectVersion('v1'));
    expect(result.current.viewerThreedmUrl).toBe('/v1.viewer.3dm');
  });

  it('is withheld when the viewer shows a different model than the version', async () => {
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('state-x', '/other.glb', { ring, selectedVersionId: 'v2' });
    });
    expect(result.current.viewerThreedmUrl).toBeNull();
  });
});

describe('useImageToCADWorkflow version files', () => {
  const downloads = [{ kind: 'casting_stl' as const, filename: 'c.stl', bytes: 1 }];
  const ring = {
    set_id: 'set-1',
    versions: [
      { asset_id: 'v1', position: 0, glb_url: '/v1.glb' },
      { asset_id: 'v2', position: 1, glb_url: '/v2.glb', downloads },
    ],
  };

  beforeEach(() => {
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response);
  });

  it('are the files of the version on screen, and only while the viewer shows it', async () => {
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('state-v2', '/v2.glb', { ring, selectedVersionId: 'v2' });
    });
    expect(result.current.versionDownloads).toMatchObject({ assetId: 'v2', downloads });

    act(() => result.current.selectVersion('v1'));
    expect(result.current.versionDownloads).toBeNull();
  });

  it('are withheld when the viewer shows a different model than the version', async () => {
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('state-x', '/other.glb', { ring, selectedVersionId: 'v2' });
    });
    expect(result.current.versionDownloads).toBeNull();
  });
});

describe('useImageToCADWorkflow hand-replaced delivery', () => {
  const downloads = [{ kind: 'casting_stl' as const, filename: 'c.stl', bytes: 1 }];
  // The delivered version was made by another run, so only its GLB ties it to this one.
  const delivered = {
    set_id: 'set-r',
    versions: [{ asset_id: 'v-del', position: 0, source_workflow_id: 'wf-admin', glb_url: '/api/artifacts/del', downloads }],
  };

  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('finds the delivered version by the GLB on screen and offers its files', async () => {
    mockFetch.mockImplementation(async (url) => (String(url).startsWith('/api/cad/models')
      ? { ok: true, status: 200, json: async () => ({ items: [delivered] }) }
      : { ok: false, status: 404, json: async () => ({}) }) as Response);
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('wf-user', '/api/artifacts/del');
    });
    await vi.waitFor(() => expect(result.current.versionDownloads).toMatchObject({ assetId: 'v-del', downloads }));
  });

  it('keeps a seeded ring when the lookup finds nothing', async () => {
    mockFetch.mockImplementation(async (url) => (String(url).startsWith('/api/cad/models')
      ? { ok: true, status: 200, json: async () => ({ items: [] }) }
      : { ok: false, status: 404, json: async () => ({}) }) as Response);
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('wf-user', '/api/artifacts/del', { ring: delivered, selectedVersionId: 'v-del' });
    });
    // The lookup gives up after its retries; the seeded ring must survive it.
    await act(async () => { await new Promise((r) => setTimeout(r, 2600)); });
    expect(mockFetch.mock.calls.some(([url]) => String(url).startsWith('/api/cad/models'))).toBe(true);
    expect(result.current.versionDownloads).toMatchObject({ assetId: 'v-del' });
  }, 10_000);
});

describe('useImageToCADWorkflow tracked run and the vault', () => {
  const downloads = [{ kind: 'stones' as const, filename: 'stones.csv', bytes: 1 }];
  const delivered = {
    set_id: 'set-r',
    versions: [{ asset_id: 'v-del', position: 0, source_workflow_id: 'wf-admin', glb_url: '/api/artifacts/del', downloads }],
  };
  const modelsCalls = () => mockFetch.mock.calls.filter(([url]) => String(url).startsWith('/api/cad/models'));

  beforeEach(() => {
    checkCredits.mockReset();
    checkCredits.mockResolvedValue(true);
    mockFetch.mockReset();
    generationsState.generations = [];
    mockFetch.mockImplementation(async (url) => {
      const path = String(url);
      if (path.startsWith('/api/run/state/')) return { ok: true, status: 200, json: async () => ({ workflow_id: 'state-new' }) } as Response;
      if (path.startsWith('/api/cad/models')) return { ok: true, status: 200, json: async () => ({ items: [delivered] }) } as Response;
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
  });

  function completeRun(glbUrl: string | null) {
    generationsState.generations = [{
      kind: 'cad', workflowId: 'state-new', status: 'completed', generationStep: '', glbUrl,
      threedmUrl: null, stlUrls: [], stepUrls: [],
    }];
  }

  it('offers the files of a hand-replaced version when the run completes with its GLB', async () => {
    const { result, rerender } = renderWorkflow();
    await act(async () => { await result.current.simulateGeneration(); });
    completeRun('/api/artifacts/del');
    rerender();
    await vi.waitFor(() => expect(result.current.versionDownloads).toMatchObject({ assetId: 'v-del', downloads }));
  });

  it("never attaches the previous model's ring to a run that completed with no GLB", async () => {
    const { result, rerender } = renderWorkflow();
    // The previous model, still in the viewer, belongs to the delivered ring.
    await act(async () => {
      await result.current.restoreCompletedWorkflow('wf-old', '/api/artifacts/del');
    });
    await vi.waitFor(() => expect(result.current.versions).toHaveLength(1));

    await act(async () => { await result.current.simulateGeneration(); });
    expect(result.current.versions).toHaveLength(0);
    const before = modelsCalls().length;
    completeRun(null);
    rerender();
    await vi.waitFor(() => expect(modelsCalls().length).toBeGreaterThan(before));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(result.current.versions).toHaveLength(0);
  });
});

describe('useImageToCADWorkflow supervised runs', () => {
  beforeEach(() => {
    checkCredits.mockReset();
    mockFetch.mockReset();
    generationsState.generations = [];
    trackCadGenerationMock.mockReset();
  });

  it('reopens the queue screen for a run still tracked as queued (header pill)', async () => {
    generationsState.generations = [{ workflowId: 'state-q', kind: 'cad', status: 'running', supervised: true, generationStep: '' }];
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) } as Response);
    const { result } = renderWorkflow();
    act(() => { result.current.handleKeepCreating(); });
    let restored: boolean | undefined;
    await act(async () => { restored = await result.current.restoreCompletedWorkflow('state-q', null); });

    expect(restored).toBe(true);
    expect(result.current.isGenerating).toBe(true);
    expect(result.current.isQueued).toBe(true);
    expect(result.current.statusNotice).toBeNull();
    expect(result.current.generationFailed).toBe(false);
  });

  // Improve My CAD hands back the new run's id on the URL; the page shows it exactly like an Improve press.
  it('reopens the progress screen for an improve run submitted from Improve My CAD', async () => {
    generationsState.generations = [{ workflowId: 'wf_9', kind: 'cad', status: 'running', generationStep: 'Analyzing your design...', label: 'Improve V2' }];
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) } as Response);
    const { result } = renderWorkflow();
    let restored: boolean | undefined;
    await act(async () => { restored = await result.current.restoreCompletedWorkflow('wf_9', null); });

    expect(restored).toBe(true);
    expect(result.current.isGenerating).toBe(true);
    expect(result.current.progressStep).toBe('building');
    expect(result.current.isQueued).toBe(false);
    expect(result.current.generationFailed).toBe(false);
  });

  it('opens a waiting run as still in progress, not as a failure', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ detail: { message: 'workflow is waiting for human input', pending_human_tasks: [] } }),
    } as Response);
    const { result } = renderWorkflow();
    let restored: boolean | undefined;
    await act(async () => { restored = await result.current.restoreCompletedWorkflow('state-q', null); });

    expect(restored).toBe(true);
    expect(result.current.generationFailed).toBe(false);
    expect(result.current.statusNotice?.title).toBe('Still in progress');
  });

  it('hands a supervised start to the tracker and shows it as queued, with no popup', async () => {
    checkCredits.mockResolvedValue(true);
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ workflow_id: 'state-1', supervised: true }) } as Response);
    const { result, rerender } = renderWorkflow();
    await act(async () => { await result.current.simulateGeneration(); });

    expect(trackCadGenerationMock).toHaveBeenCalledWith(expect.objectContaining({ workflowId: 'state-1', supervised: true }));
    expect(result.current.statusNotice).toBeNull();

    generationsState.generations = [{
      kind: 'cad', workflowId: 'state-1', status: 'running', generationStep: 'Analyzing your design...', supervised: true,
    }];
    rerender();
    expect(result.current.isQueued).toBe(true);
  });

  it('is sending from Generate until the start reply, then not', async () => {
    checkCredits.mockResolvedValue(true);
    let reply!: (r: Response) => void;
    mockFetch.mockReturnValue(new Promise<Response>((resolve) => { reply = resolve; }));
    const { result } = renderWorkflow();
    let started!: Promise<boolean>;
    act(() => { started = result.current.simulateGeneration(); });
    await waitFor(() => expect(result.current.isSending).toBe(true));
    await act(async () => {
      reply({ ok: true, json: async () => ({ workflow_id: 'state-2', supervised: true }) } as Response);
      await started;
    });
    expect(result.current.isSending).toBe(false);
  });

  it('stops sending when the start fails', async () => {
    checkCredits.mockResolvedValue(true);
    mockFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) } as Response);
    const { result } = renderWorkflow();
    await act(async () => { await result.current.simulateGeneration(); });
    expect(result.current.isSending).toBe(false);
  });

  it('hands a supervised improve start to the tracker with the flag', async () => {
    checkCredits.mockResolvedValue(true);
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ workflow_id: 'state-imp', supervised: true }) } as Response);
    const ring = {
      set_id: 'set-1',
      versions: [{ asset_id: 'v1', position: 0, glb_url: '/v1.glb', viewer_threedm_url: '/v1.viewer.3dm', improvable: true }],
    };
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('state-r', '/v1.glb', { ring, selectedVersionId: 'v1' });
    });
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ workflow_id: 'state-imp', supervised: true }) } as Response);
    await act(async () => { await result.current.improveFromLatestVersion(); });

    expect(mockFetch).toHaveBeenCalledWith('/api/cad/versions/v1/improve', expect.objectContaining({ method: 'POST' }));
    expect(trackCadGenerationMock).toHaveBeenCalledWith(expect.objectContaining({ workflowId: 'state-imp', supervised: true }));
  });

  it('says nothing extra when the start reply is not supervised', async () => {
    checkCredits.mockResolvedValue(true);
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ workflow_id: 'state-1', supervised: false }) } as Response);
    const { result } = renderWorkflow();
    await act(async () => { await result.current.simulateGeneration(); });
    expect(result.current.statusNotice).toBeNull();
    expect(trackCadGenerationMock).toHaveBeenCalledWith(expect.not.objectContaining({ supervised: true }));
    expect(result.current.isQueued).toBe(false);
  });
});

describe('useImageToCADWorkflow metal weight', () => {
  const au14y = { id: 'au14y', label: '14K Yellow Gold', name: '14K Yellow Gold', family: 'gold' as const, karat: 14, colour: 'yellow' as const,
    density_g_cm3: 12.76, density_cited: '12.76', alloy: 'UPMR 204 Standard Yellow', source_url: 'https://www.unitedpmr.com/wp-content/uploads/2021/07/204.pdf' };
  const weightTarget = { grams: 28, tolerance_pct: 5, alloy_id: 'au14y' };

  beforeEach(() => {
    checkCredits.mockReset();
    mockFetch.mockReset();
  });

  it('sends material and weight_target, and keeps them for the run it started', async () => {
    checkCredits.mockResolvedValue(true);
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ workflow_id: 'state-w' }) } as Response);
    const { result } = renderHook(() => useImageToCADWorkflow({
      model: 'test', prompt: 'a band', referenceImages: [], cadRoute: '/text-to-cad', onWorkspaceActivate: vi.fn(),
      material: au14y, weightTarget,
    }));
    await act(async () => { await result.current.simulateGeneration(); });

    const body = JSON.parse(String(startCalls()[0][1]?.body));
    expect(body.payload.material).toEqual({
      alloy: '14K Yellow Gold', density_g_cm3: 12.76,
      density_source: 'UPMR 204 Standard Yellow: https://www.unitedpmr.com/wp-content/uploads/2021/07/204.pdf',
    });
    expect(body.payload.weight_target).toEqual(weightTarget);
    expect(result.current.metalWeight.target).toEqual({ grams: 28, tolerancePct: 5, alloyId: 'au14y' });
    expect(result.current.metalWeight.requestedAlloyId).toBe('au14y');
    // No result yet: nothing measured, so nothing to show.
    expect(result.current.metalWeight.source.available).toBe(false);
  });

  it('weighs a restored version from its metal_volume_mm3', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response);
    const ring = { set_id: 'set-w', versions: [{ asset_id: 'v1', position: 0, glb_url: '/v1.glb', metal_volume_mm3: 2192.4 }] };
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('state-v1', '/v1.glb', { ring, selectedVersionId: 'v1' });
    });
    expect(result.current.metalWeight.key).toBe('v1');
    expect(result.current.metalWeight.source).toEqual({ available: true, volumeMm3: 2192.4, from: 'version' });
  });

  it('says not available for an old run whose version has no volume', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response);
    const ring = { set_id: 'set-o', versions: [{ asset_id: 'v1', position: 0, glb_url: '/v1.glb' }] };
    const { result } = renderWorkflow();
    await act(async () => {
      await result.current.restoreCompletedWorkflow('state-old', '/v1.glb', { ring, selectedVersionId: 'v1' });
    });
    expect(result.current.metalWeight.source.available).toBe(false);
  });
});
