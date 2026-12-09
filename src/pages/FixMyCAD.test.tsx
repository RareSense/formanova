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
  fetchCadRings: vi.fn(),
  fetchVersionDownloadLink: vi.fn(),
  versionLabel: (v: { position: number }) => `V${v.position + 1}`,
  improveWorkflowFor: () => 'ring_cad_improve',
}));
vi.mock('@/contexts/CreditsContext', () => ({ useCredits: () => ({ available: 300 }) }));
vi.mock('@/hooks/use-estimated-cost', () => ({ useEstimatedCost: () => ({ cost: 140, loading: false }) }));
vi.mock('@/lib/generation-history-api', () => ({ listMyWorkflows: vi.fn() }));

const ring = {
  set_id: 's',
  jewelry_type: 'ring',
  versions: [
    { asset_id: 'a1', position: 0, source_workflow_id: 'w1', glb_url: '/one.glb' },
    { asset_id: 'a2', position: 1, source_workflow_id: 'w2', glb_url: '/two.glb' },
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
      facts: expect.objectContaining({ words: 'a pear ring', size: '' }),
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
});
