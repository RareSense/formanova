/**
 * Sending from the Improve My CAD screen (build flag on): the live price is shown
 * before anything is sent, too few credits keep the draft, a version that
 * cannot be improved never reaches the server, and only a started improve
 * counts as sent.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { forwardRef, useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startImproveFromVersion } from '@/lib/cad-versions-api';
import { STILL_MS } from './FixStage';
import { FixScreen, type FixScreenProps, type FixSend } from './FixScreen';

// Each test mounts the whole screen; slow on a busy full run.
vi.setConfig({ testTimeout: 15_000 });
vi.mock('@/components/text-to-cad/CADCanvas', () => ({
  default: forwardRef(function Canvas({ onModelReady }: { onModelReady?: () => void }, _ref) {
    useEffect(() => { onModelReady?.(); }, [onModelReady]);
    return <canvas />;
  }),
}));
vi.mock('@/lib/gpu-detect', () => ({ getRefractionSupport: () => ({ safe: false }), recordRefractionCrash: vi.fn() }));
vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn(async () => new Response('{}', { status: 404 })) }));
vi.mock('@/lib/cad-versions-api', () => ({ startImproveFromVersion: vi.fn() }));
const upload = vi.hoisted(() => vi.fn(async (src: string) => ({ asset_id: `asset-${src.slice(-3)}`, sha256: 'x' })));
vi.mock('@/lib/fix-my-cad/draft-api', async (original) => ({
  ...(await original<typeof import('@/lib/fix-my-cad/draft-api')>()),
  reference: upload,
}));
const preflight = vi.hoisted(() => vi.fn(async (_workflow: string) => true));
vi.mock('@/hooks/use-credit-preflight', () => ({
  useCreditPreflight: () => ({ checkCredits: preflight, checking: false }),
}));
vi.mock('@/lib/fix-my-cad/pictures', () => ({
  composePicture: vi.fn(async () => 'data:image/jpeg;base64,mkd'),
  fileToPicture: vi.fn(async () => null),
}));

const send = (over: Partial<FixSend> = {}): FixSend => ({
  workflow: 'ring_cad_improve',
  priceCredits: 140,
  creditsAvailable: 300,
  improvable: true,
  unavailableReason: null,
  onStarted: vi.fn(),
  ...over,
});
const props = (over: Partial<FixScreenProps> = {}): FixScreenProps => ({
  userId: 'u1',
  assetId: 'a1',
  glbUrl: '/ring.glb',
  versionName: 'V1',
  jewelryType: 'ring',
  facts: { words: 'a pear ring', pieceType: 'Ring', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  inputs: { status: 'ready', photos: [] },
  onClose: vi.fn(),
  send: send(),
  ...over,
});

const open = async (p: FixScreenProps) => {
  render(<MemoryRouter><FixScreen {...p} /></MemoryRouter>);
  await act(async () => {});
};
const press = async (name: string | RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const type = async (text: string) => {
  fireEvent.change(screen.getByLabelText('Type to the guide'), { target: { value: text } });
  await press('Say it');
};
/** One change in the draft, added the normal way: type, Yes, then "that is all" opens My changes. */
const addOneChange = async () => {
  await type('make the band thinner');
  await press('Yes, add it');
  await press('No, that is all');
};
/** How many changes are in the saved draft. */
const saved = () => JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1') ?? '{"changes":[]}').changes.length;
const sheet = () => screen.getByRole('dialog', { name: 'Submit my changes' });

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,view');
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('Submit my changes, send switched on', () => {
  it('shows the live price and the balance first, and charges nothing until Send is pressed', async () => {
    await open(props());
    await addOneChange();
    await press('Submit my changes');
    expect(sheet().textContent).toMatch(/140 credits/);
    expect(sheet().textContent).toMatch(/300 credits/);
    // Owner 2026-12-10: the changes are summed up before Yes, submit.
    const list = within(sheet()).getByRole('list', { name: 'Your changes' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([expect.stringMatching(/make the band thinner/i)]);
    expect(sheet().textContent).toMatch(/Nothing is charged until you press/);
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    await press('Not now');
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    expect(saved()).toBe(1);
  });

  it('starts the improve with the notes in fix_request, then says sent and clears the draft', async () => {
    vi.mocked(startImproveFromVersion).mockResolvedValue({ workflow_id: 'wf_9' });
    const p = props();
    await open(p);
    await addOneChange();
    await press('Submit my changes');
    await press('Yes, submit');
    await waitFor(() => expect(startImproveFromVersion).toHaveBeenCalledOnce());
    const [assetId, body] = vi.mocked(startImproveFromVersion).mock.calls[0];
    expect(assetId).toBe('a1');
    expect(body).toMatchObject({
      schema: 1,
      changes: [{ text: 'make the band thinner', source: 'words' }],
    });
    expect(p.send!.onStarted).toHaveBeenCalledWith({ workflow_id: 'wf_9' });
    await waitFor(() => expect(sheet().textContent).toMatch(/Submitted\. Your improved CAD is in the queue\./));
    expect(sheet().textContent).toMatch(/140 credits were charged/);
    expect(sheet().textContent).toMatch(/Close to see its progress on your CAD page/);
    expect(saved()).toBe(0);
  });

  it('checks credits with the shared preflight for this workflow before starting', async () => {
    vi.mocked(startImproveFromVersion).mockResolvedValue({ workflow_id: 'wf_9' });
    await open(props());
    await addOneChange();
    await press('Submit my changes');
    await press('Yes, submit');
    await waitFor(() => expect(preflight).toHaveBeenCalledWith('ring_cad_improve', 1));
  });

  it('keeps the draft and sends nothing when the preflight says not enough credits', async () => {
    preflight.mockResolvedValueOnce(false);
    await open(props());
    await addOneChange();
    await press('Submit my changes');
    await press('Yes, submit');
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    expect(sheet().textContent).toMatch(/saved/i);
    expect(saved()).toBe(1);
  });

  it('says not enough credits up front, with the draft kept and a way to get credits', async () => {
    await open(props({ send: send({ creditsAvailable: 100 }) }));
    await addOneChange();
    await press('Submit my changes');
    expect(sheet().textContent).toMatch(/not enough credits/i);
    expect(sheet().textContent).toMatch(/saved/i);
    expect(screen.queryByRole('button', { name: /Yes, submit/ })).toBeNull();
    await press('Get credits');
    expect(preflight).toHaveBeenCalledWith('ring_cad_improve', 1);
    expect(startImproveFromVersion).not.toHaveBeenCalled();
  });

  it('keeps the draft when the server answers 402 after the check', async () => {
    const { CadImproveError } = await vi.importActual<typeof import('@/lib/cad-versions-api')>('@/lib/cad-versions-api');
    vi.mocked(startImproveFromVersion).mockRejectedValue(new CadImproveError('insufficient_credits', 'no'));
    await open(props());
    await addOneChange();
    await press('Submit my changes');
    await press('Yes, submit');
    expect(await screen.findByText(/not enough credits/i)).toBeTruthy();
    expect(screen.queryByText(/Submitted\. Your improved CAD is in the queue\./)).toBeNull();
  });

  it.each([
    ['already_running', /already being improved/i],
    ['not_improvable', /cannot be improved/i],
    ['notes_unavailable', /cannot be sent for this design/i],
    ['notes_invalid', /could not be accepted/i],
    ['unknown', /Nothing was charged/i],
  ])('says in plain words when the server refuses (%s), and never says sent', async (failure, words) => {
    const { CadImproveError } = await vi.importActual<typeof import('@/lib/cad-versions-api')>('@/lib/cad-versions-api');
    vi.mocked(startImproveFromVersion).mockRejectedValue(new CadImproveError(failure as never, 'x'));
    await open(props());
    await addOneChange();
    await press('Submit my changes');
    await press('Yes, submit');
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.queryByText(/Submitted\. Your improved CAD is in the queue\./)).toBeNull();
    expect(saved()).toBe(1);
  });

  it('does not start when a picture could not be saved: nothing is sent or charged', async () => {
    upload.mockRejectedValueOnce(new Error('picture_not_saved'));
    // A drawn change carries a marked picture, which is uploaded at send time.
    await open(props());
    // The piece stops; the user just picks Circle and draws.
    await act(async () => { await new Promise((r) => setTimeout(r, STILL_MS + 60)); });
    await press('Circle');
    const surface = screen.getByTestId('mark-surface');
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { left: 0, top: 0, width: 300, height: 150, right: 300, bottom: 150, x: 0, y: 0, toJSON: () => ({}) } as DOMRect,
    );
    const at = (kind: string, x: number, y: number) => fireEvent(surface, new MouseEvent(kind, { bubbles: true, clientX: x, clientY: y }));
    at('pointerdown', 10, 10); at('pointermove', 100, 80); at('pointerup', 100, 80);
    await type('this part');
    await press('Yes, add it');
    await press('No, that is all');
    await press('Submit my changes');
    await press('Yes, submit');
    expect(await screen.findByText(/pictures could not be saved/i)).toBeTruthy();
    expect(startImproveFromVersion).not.toHaveBeenCalled();
  });

  it('does not offer to send a version that cannot be improved, and says why', async () => {
    await open(props({ send: send({ improvable: false, unavailableReason: 'This older design can no longer be improved.' }) }));
    await addOneChange();
    await press('Submit my changes');
    expect(sheet().textContent).toMatch(/can no longer be improved/);
    expect(sheet().textContent).toMatch(/saved/i);
    expect(screen.queryByRole('button', { name: /Yes, submit/ })).toBeNull();
    expect(startImproveFromVersion).not.toHaveBeenCalled();
  });

  it('does not offer to send while the price is unknown', async () => {
    await open(props({ send: send({ priceCredits: null }) }));
    await addOneChange();
    await press('Submit my changes');
    expect(sheet().textContent).toMatch(/price could not be loaded/i);
    expect(screen.queryByRole('button', { name: /Yes, submit/ })).toBeNull();
  });

  it('presses Send only once', async () => {
    let finish: (v: { workflow_id: string }) => void = () => {};
    vi.mocked(startImproveFromVersion).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await open(props());
    await addOneChange();
    await press('Submit my changes');
    await press('Yes, submit');
    expect(screen.getByRole('button', { name: /Submitting/ }).hasAttribute('disabled')).toBe(true);
    await act(async () => { finish({ workflow_id: 'wf' }); });
    expect(startImproveFromVersion).toHaveBeenCalledOnce();
  });

  it('with no send prop the screen is exactly as before: not available, nothing started', async () => {
    await open(props({ send: undefined }));
    await addOneChange();
    await press('Submit my changes');
    expect(sheet().textContent).toMatch(/Submitting is not open yet/);
    expect(startImproveFromVersion).not.toHaveBeenCalled();
  });
});
