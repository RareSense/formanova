/** The Revise My CAD overlay: fed only with what the version really has; closing leaves the CAD page as it was. */
import { render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchCadRings } from '@/lib/cad-versions-api';
import { listMyWorkflows } from '@/lib/generation-history-api';
import { FixMyCadOverlay } from './FixMyCadOverlay';
import { returnAddress, submittedRunAddress } from '@/lib/fix-my-cad/return-address';

const seen = vi.fn();
vi.mock('@/components/fix-my-cad/FixScreen', () => ({
  FixScreen: (props: Record<string, unknown>) => { seen(props); return <div>fix screen</div>; },
}));
const seenNoCall = vi.fn();
vi.mock('@/components/fix-my-cad/NoCallScreen', () => ({
  NoCallScreen: (props: Record<string, unknown>) => { seenNoCall(props); return <div>no call screen</div>; },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'owner@example.com' } }) }));
vi.mock('@/lib/cad-versions-api', () => ({
  canImproveVersion: (v: { improvable?: boolean }) => v?.improvable === true,
  isImprovementExhausted: (v: { improve_unavailable_reason?: string }) => v?.improve_unavailable_reason === 'improvement_exhausted',
  isLegacyWorkflowRetired: (v: { improve_unavailable_reason?: string }) => v?.improve_unavailable_reason === 'legacy_workflow_retired',
  fetchCadRings: vi.fn(),
  fetchVersionDownloadLink: vi.fn(),
  versionLabel: (v: { position: number }) => `V${v.position + 1}`,
  improveWorkflowFor: () => 'ring_cad_improve',
}));
const refreshCredits = vi.fn();
vi.mock('@/contexts/CreditsContext', () => ({ useCredits: () => ({ available: 300, refreshCredits }) }));
const trackCadGeneration = vi.fn();
vi.mock('@/contexts/GenerationsContext', () => ({ useGenerations: () => ({ trackCadGeneration }) }));
vi.mock('@/hooks/use-estimated-cost', () => ({ useEstimatedCost: () => ({ cost: 140, loading: false }) }));
vi.mock('@/lib/generation-history-api', () => ({ listMyWorkflows: vi.fn() }));

const ring = {
  set_id: 's',
  jewelry_type: 'ring',
  versions: [
    { asset_id: 'a1', position: 0, source_workflow_id: 'w1', glb_url: '/one.glb' },
    { asset_id: 'a2', position: 1, source_workflow_id: 'w2', glb_url: '/two.glb', improvable: true },
  ],
};

function Workspace() {
  const { pathname, search } = useLocation();
  return <div>workspace<span data-testid="at">{`${pathname}${search}`}</span></div>;
}

const closed = vi.fn();
function Page({ from, mode }: { from: string; mode: 'call' | 'nocall' }) {
  return <><Workspace /><FixMyCadOverlay assetId="a2" userId="u1" from={from} mode={mode} onClose={closed} /></>;
}
const open = (from = '/image-to-cad?workflow_id=w2', mode: 'call' | 'nocall' = 'call') => render(
  <MemoryRouter initialEntries={[from]}>
    <Routes>
      <Route path="/image-to-cad" element={<Page from={from} mode={mode} />} />
      <Route path="/text-to-cad" element={<Page from={from} mode={mode} />} />
    </Routes>
  </MemoryRouter>,
);

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe('FixMyCadOverlay', () => {
  it('opens the asked version with the original words and photos of the first run', async () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'Owner@example.com');
    vi.mocked(fetchCadRings).mockResolvedValue([ring] as never);
    vi.mocked(listMyWorkflows).mockResolvedValue([
      { workflow_id: 'w1', prompt: 'a pear ring', reference_image_urls: ['/api/artifacts/x'] },
    ] as never);
    open();
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({
      assetId: 'a2',
      glbUrl: '/two.glb',
      versionName: 'V2',
      inputs: { status: 'ready', photos: ['/api/artifacts/x'] },
      facts: expect.objectContaining({ words: 'a pear ring', dimensions: '' }),
    })));
  });

  it('says the originals failed to load when the first run is not found', async () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    vi.mocked(fetchCadRings).mockResolvedValue([ring] as never);
    vi.mocked(listMyWorkflows).mockResolvedValue([]);
    open();
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({
      inputs: { status: 'failed', photos: [] },
    })));
  });

  it('says so when the version is not in the account', async () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    vi.mocked(fetchCadRings).mockResolvedValue([]);
    open();
    expect(await screen.findByText(/could not open this design/i)).toBeTruthy();
  });

  // Owner 2026-12-10: the call card shows at once; the version and its inputs load behind it.
  it('shows the call screen at once, before the version is found, and the piece once it is', async () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    let found: (rings: unknown) => void = () => {};
    vi.mocked(fetchCadRings).mockReturnValue(new Promise((resolve) => { found = resolve; }) as never);
    vi.mocked(listMyWorkflows).mockResolvedValue([]);
    open();
    expect(screen.getByText('fix screen')).toBeTruthy();
    expect(screen.queryByText(/opening your design/i)).toBeNull();
    expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({
      glbUrl: null, voice: expect.objectContaining({ ready: false }), inputs: expect.objectContaining({ status: 'loading' }),
    }));
    found([ring]);
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({
      glbUrl: '/two.glb', voice: expect.objectContaining({ ready: true }),
    })));
  });

  // The staging bug (2026-12-10): the first run was older than the newest 100 runs, so its inputs never loaded.
  it('finds the first run past the newest 100 runs and reads its photos, words, metal and weight from the request', async () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
    vi.mocked(fetchCadRings).mockResolvedValue([ring] as never);
    const newer = Array.from({ length: 100 }, (_, i) => ({ workflow_id: `n${i}` }));
    const sha = 'ab'.repeat(32);
    vi.mocked(listMyWorkflows).mockImplementation(async (_limit, offset) => (offset === 0 ? newer : [{
      workflow_id: 'w1',
      input: {
        user_description: 'an oval halo', reference_image_artifacts: [{ uri: `azure://cas/hashed/${sha}` }],
        material: { alloy: '18K White Gold (nickel)' }, weight_target: { grams: 6, tolerance_pct: 10 },
      },
    }]) as never);
    open();
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({
      inputs: { status: 'ready', photos: [`/api/artifacts/${sha}`] },
      facts: expect.objectContaining({ words: 'an oval halo', metal: '18K White Gold (nickel)', weightAsked: '6 g (+/- 10%)' }),
    })));
  });

  // Owner 2026-12-10: no call means no Ruby and no AI, on the same screen.
  it('in No call mode hands the screen no call at all', async () => {
    vi.mocked(fetchCadRings).mockResolvedValue([ring] as never);
    vi.mocked(listMyWorkflows).mockResolvedValue([]);
    open(undefined, 'nocall');
    await waitFor(() => expect(seenNoCall).toHaveBeenLastCalledWith(expect.objectContaining({ glbUrl: '/two.glb', assetId: 'a2' })));
    expect(seen).not.toHaveBeenCalled();
    expect(screen.queryByText('fix screen')).toBeNull();
  });

  it('a version it cannot open says so over the page, and Go back only closes it', async () => {
    vi.mocked(fetchCadRings).mockResolvedValue([]);
    open();
    const back = await screen.findByRole('button', { name: 'Go back' });
    act(() => { back.click(); });
    expect(closed).toHaveBeenCalledOnce();
    expect(screen.getByTestId('at').textContent).toBe('/image-to-cad?workflow_id=w2');
  });

  it('goes back to the exact CAD page address it came from', () => {
    expect(returnAddress('/image-to-cad?workflow_id=w9&tab=2', 'w2')).toBe('/image-to-cad?workflow_id=w9&tab=2');
    expect(returnAddress('/image-to-cad', 'w2')).toBe('/image-to-cad?workflow_id=w2');
    expect(returnAddress('/image-to-cad?tab=2', 'w2')).toBe('/image-to-cad?tab=2&workflow_id=w2');
    expect(returnAddress('/image-to-cad', null)).toBe('/image-to-cad');
  });

  // Owner 2026-12-10: after a submit the CAD page opens on the new run, the way the Improve button shows it.
  it('points a submitted run at the CAD page it came from, replacing the old run and model', () => {
    expect(submittedRunAddress('/image-to-cad?workflow_id=w2&glb=%2Ftwo.glb&tab=2', 'wf_9')).toBe('/image-to-cad?tab=2&workflow_id=wf_9');
    expect(submittedRunAddress('/image-to-cad', 'wf_9')).toBe('/image-to-cad?workflow_id=wf_9');
    expect(submittedRunAddress('/text-to-cad?workflow_id=w2', 'wf 9')).toBe('/text-to-cad?workflow_id=wf+9');
  });

  describe('sending', () => {
    const load = async (changes: Partial<typeof ring> & Record<string, unknown> = {}, version: Record<string, unknown> = {}) => {
      vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
      const made = { ...ring, ...changes, versions: [ring.versions[0], { ...ring.versions[1], ...version }] };
      vi.mocked(fetchCadRings).mockResolvedValue([made] as never);
      vi.mocked(listMyWorkflows).mockResolvedValue([]);
      open();
      await waitFor(() => expect(seen).toHaveBeenCalled());
    };
    const lastSend = () => seen.mock.calls.at(-1)![0].send as Record<string, unknown> | undefined;

    it('is off unless its own build flag is on, whatever the allow list says', async () => {
      await load();
      expect(lastSend()).toBeUndefined();
    });

    it('with the flag on, hands the screen the live price, the balance and the improve workflow', async () => {
      vi.stubEnv('VITE_FIX_MY_CAD_SEND', 'true');
      await load();
      expect(lastSend()).toMatchObject({
        workflow: 'ring_cad_improve', priceCredits: 140, creditsAvailable: 300, improvable: true, unavailableReason: null,
      });
    });

    it.each([
      ['not improvable', { improvable: false }, {}, /cannot be improved/i],
      ['exhausted', { improvable: false, improve_unavailable_reason: 'improvement_exhausted' }, {}, /nothing more to improve/i],
      ['retired', { improvable: false, improve_unavailable_reason: 'legacy_workflow_retired' }, {}, /older design/i],
      ['already running', {}, { improve_running: true }, /already being improved/i],
    ])('says why when the version is %s', async (_name, version, ringChange, words) => {
      vi.stubEnv('VITE_FIX_MY_CAD_SEND', 'true');
      await load(ringChange, version);
      expect(lastSend()).toMatchObject({ improvable: false, unavailableReason: expect.stringMatching(words) });
    });

    it('tracks the started run, refreshes the balance and marks a supervised run', async () => {
      vi.stubEnv('VITE_FIX_MY_CAD_SEND', 'true');
      await load();
      (lastSend()!.onStarted as (s: unknown) => void)({ workflow_id: 'wf_9', supervised: true });
      expect(trackCadGeneration).toHaveBeenCalledWith(expect.objectContaining({
        workflowId: 'wf_9', cadRoute: '/image-to-cad', supervised: true, label: 'Improve V2',
      }));
      expect(refreshCredits).toHaveBeenCalled();
    });

    it('closing after a submit lands on the CAD page with the new run, so its progress and queue show', async () => {
      vi.stubEnv('VITE_FIX_MY_CAD_SEND', 'true');
      await load();
      act(() => { (lastSend()!.onStarted as (s: unknown) => void)({ workflow_id: 'wf_9', supervised: true }); });
      act(() => { (seen.mock.calls.at(-1)![0].onClose as () => void)(); });
      expect(screen.getByTestId('at').textContent).toBe('/image-to-cad?workflow_id=wf_9');
      expect(closed).toHaveBeenCalledOnce();
    });

    it('a submit from Text to CAD is tracked for that page and closes back to it', async () => {
      vi.stubEnv('VITE_FIX_MY_CAD_SEND', 'true');
      vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', 'owner@example.com');
      vi.mocked(fetchCadRings).mockResolvedValue([ring] as never);
      vi.mocked(listMyWorkflows).mockResolvedValue([]);
      open('/text-to-cad?workflow_id=w2');
      await waitFor(() => expect(lastSend()).toBeDefined());
      act(() => { (lastSend()!.onStarted as (s: unknown) => void)({ workflow_id: 'wf_9' }); });
      expect(trackCadGeneration).toHaveBeenCalledWith(expect.objectContaining({ workflowId: 'wf_9', cadRoute: '/text-to-cad' }));
      act(() => { (seen.mock.calls.at(-1)![0].onClose as () => void)(); });
      expect(screen.getByTestId('at').textContent).toBe('/text-to-cad?workflow_id=wf_9');
    });

    // Owner 2026-12-10: closing without a submit only removes the overlay; the page does not move or reload.
    it('closing without a submit only closes the overlay, the address stays as it was', async () => {
      vi.stubEnv('VITE_FIX_MY_CAD_SEND', 'true');
      await load();
      act(() => { (seen.mock.calls.at(-1)![0].onClose as () => void)(); });
      expect(closed).toHaveBeenCalledOnce();
      expect(screen.getByTestId('at').textContent).toBe('/image-to-cad?workflow_id=w2');
    });
  });
});
