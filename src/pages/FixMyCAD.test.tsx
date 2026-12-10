/** The Improve My CAD route: gated, and fed only with what the version really has. */
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchCadRings } from '@/lib/cad-versions-api';
import { listMyWorkflows } from '@/lib/generation-history-api';
import FixMyCAD from './FixMyCAD';

const seen = vi.fn();
vi.mock('@/components/fix-my-cad/FixScreen', () => ({
  FixScreen: (props: Record<string, unknown>) => { seen(props); return <div>fix screen</div>; },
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

const open = () => render(
  <MemoryRouter initialEntries={['/image-to-cad/fix/a2']}>
    <Routes>
      <Route path="/image-to-cad/fix/:assetId" element={<FixMyCAD />} />
      <Route path="/image-to-cad" element={<div>workspace</div>} />
    </Routes>
  </MemoryRouter>,
);

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe('FixMyCAD route', () => {
  it('sends people off the allow list back to the workspace without loading anything', () => {
    vi.stubEnv('VITE_FIX_MY_CAD_ALLOWLIST_EMAILS', '');
    open();
    expect(screen.getByText('workspace')).toBeTruthy();
    expect(fetchCadRings).not.toHaveBeenCalled();
  });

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
    expect(seen).not.toHaveBeenCalled();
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
  });
});
