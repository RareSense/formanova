/**
 * Changing a line of the original request on the Improve My CAD screen: by the
 * user's own Save beside the piece, or by their Yes on Ruby's card. Only real
 * values, "was -> now" on the line, one item on the change list, and the piece
 * shows a pending or accepted metal (put back on Cancel or No).
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { forwardRef, useEffect, useImperativeHandle } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ToolRunner } from '@/lib/ruby-call/delegation';
import type { CallCallbacks, StartOptions, WebRTCCall } from '@/lib/ruby-call/webrtc-call';
import { MemoryRouter } from 'react-router-dom';
import { FixScreen, type FixScreenProps } from './FixScreen';

const viewer = vi.hoisted(() => ({
  applyMetalToAll: vi.fn((_id: string) => 3),
  getSnapshot: vi.fn(() => ({ meshDataList: [], assignedMaterials: {} })),
  restoreSnapshot: vi.fn(),
}));
vi.mock('@/components/text-to-cad/CADCanvas', () => ({
  default: forwardRef(function Canvas({ onModelReady }: { onModelReady?: () => void }, ref) {
    useImperativeHandle(ref, () => viewer);
    useEffect(() => { onModelReady?.(); }, [onModelReady]);
    return <canvas />;
  }),
}));
vi.mock('@/lib/gpu-detect', () => ({ getRefractionSupport: () => ({ safe: false }), recordRefractionCrash: vi.fn() }));
vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/cad-versions-api', () => ({ startImproveFromVersion: vi.fn() }));
vi.mock('@/lib/fix-my-cad/pictures', () => ({ composePicture: vi.fn(async () => null), fileToPicture: vi.fn(async () => null) }));
vi.mock('@/lib/fix-my-cad/call-record', async (original) => ({
  ...(await original<typeof import('@/lib/fix-my-cad/call-record')>()),
  saveFixCall: vi.fn(async () => true), saveFixCallOnPageHide: vi.fn(), retryFixCalls: vi.fn(async () => 0),
}));
vi.setConfig({ testTimeout: 20_000 });

beforeAll(() => {
  const proto = window.HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.hasPointerCapture ??= () => false;
  proto.releasePointerCapture ??= () => undefined;
  proto.scrollIntoView ??= () => undefined;
});

let engine: { run: ToolRunner; notes: string[]; says: (text: string) => void };
const facts = { words: 'a pear ring', pieceType: 'Ring', dimensions: '', metal: '14K Yellow Gold', weightAsked: '6 g (+/- 10%)', weightMade: '' };
const base: FixScreenProps = {
  userId: 'u1', assetId: 'a1', glbUrl: '/ring.glb', versionName: 'V1', jewelryType: 'ring', facts,
  inputs: { status: 'ready', photos: ['data:image/png;base64,orig'] },
  onClose: vi.fn(),
};
const withCall = (): FixScreenProps => ({
  ...base,
  voice: {
    ready: true, version: { improvable: true }, priceCredits: 140, creditsAvailable: 300,
    createCall: (callbacks: CallCallbacks) => {
      const fake = {
        run: null as unknown as ToolRunner,
        notes: [] as string[],
        start: vi.fn(async (options: StartOptions) => { fake.run = options.runTool!; callbacks.onState?.('live'); }),
        appendInstruction: (text: string) => { fake.notes.push(text); return true; },
        sendUserText: () => true,
        toggleMute: vi.fn(),
        end: vi.fn(async () => { callbacks.onEnded?.({ turns: [], reason: 'user' }); }),
        says: (text: string) => callbacks.onTranscript?.([{ role: 'ruby', text, start_ms: null, end_ms: null }]),
      };
      engine = fake;
      return fake as unknown as WebRTCCall;
    },
  },
});

const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 80)); }); };
const open = async (props: FixScreenProps = base) => {
  render(<MemoryRouter><FixScreen {...props} /></MemoryRouter>);
  await settle();
  await settle();
  // Ruby asks first; the 3D view (with the request beside it) opens on their yes.
  if (props.voice) {
    await act(async () => { await engine.run('open_3d_view', {}); });
    await settle();
  }
};
const press = async (name: string | RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const stored = () => JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1') ?? '{"changes":[],"edits":{}}');
const chooseMetal = async (name: string) => {
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'New metal' }), { key: 'Enter' });
  await act(async () => { fireEvent.click(await screen.findByRole('option', { name })); });
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,view');
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('changing a line of the original request', () => {
  it('replaces the old strip: their inputs are grouped beside the piece, no order card', async () => {
    await open();
    expect(screen.getByRole('complementary', { name: 'What you gave us' })).toBeTruthy();
    expect(screen.queryByTestId('inspect-strip')).toBeNull();
    expect(screen.queryByText(/your order/i)).toBeNull();
  });

  it('a saved metal shows was -> now, adds one change Send carries, and recolours the piece', async () => {
    await open();
    await press('Change metal: 14K Yellow Gold');
    await chooseMetal('18K Rose Gold');
    expect(viewer.getSnapshot).toHaveBeenCalledTimes(1);
    expect(viewer.applyMetalToAll).toHaveBeenLastCalledWith('gold-rose-polished');
    await press('Save');
    expect(screen.getByRole('button', { name: 'Change metal: 18K Rose Gold, was 14K Yellow Gold' })).toBeTruthy();
    expect(stored().edits).toEqual({ metal: '18K Rose Gold' });
    expect(stored().changes.map((c: { text: string }) => c.text)).toEqual(['Metal: 14K Yellow Gold -> 18K Rose Gold']);
    expect(viewer.restoreSnapshot).not.toHaveBeenCalled();
  });

  it('Cancel puts the line and the piece back as they were', async () => {
    await open();
    await press('Change metal: 14K Yellow Gold');
    await chooseMetal('Sterling Silver 925');
    expect(viewer.applyMetalToAll).toHaveBeenLastCalledWith('silver-natural-polished');
    await press('Cancel');
    expect(viewer.restoreSnapshot).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Change metal: 14K Yellow Gold' })).toBeTruthy();
    expect(stored().changes).toEqual([]);
  });

  it('removing the edit from My changes puts the line back', async () => {
    await open(withCall());
    await act(async () => { engine.says("Hi, I'm Ruby. What would you like to change?"); });
    await press('Change weight: 6 g (+/- 10%)');
    fireEvent.change(screen.getByLabelText('New weight in grams'), { target: { value: '8' } });
    await press('Save');
    expect(stored().changes).toHaveLength(1);
    await act(async () => engine.run('open_my_changes', {}));
    await settle();
    const sheet = screen.getByRole('dialog', { name: 'My changes' });
    await act(async () => { fireEvent.click(within(sheet).getAllByRole('button', { name: /remove/i })[0]); });
    expect(stored().changes).toEqual([]);
    expect(stored().edits).toEqual({});
    expect(screen.getByRole('button', { name: 'Change weight: 6 g (+/- 10%)' })).toBeTruthy();
  });
});

describe('Ruby proposing a request edit', () => {
  it('shows a card with the real values, changes nothing before Yes, previews the metal, and No puts it back', async () => {
    await open(withCall());
    await act(async () => { engine.says("Hi, I'm Ruby. What would you like to change?"); });
    const shown = await act(async () => engine.run('propose_request_edit', { field: 'metal', value: '18K White Gold (nickel)' }));
    await settle();
    expect(shown).toMatchObject({ ok: true, changed: false, added: false });
    expect(screen.getByText('Metal: 14K Yellow Gold → 18K White Gold?')).toBeTruthy();
    expect(stored().changes).toEqual([]);
    expect(viewer.applyMetalToAll).toHaveBeenLastCalledWith('gold-white-polished');
    await press('No');
    expect(viewer.restoreSnapshot).toHaveBeenCalledTimes(1);
    expect(stored().changes).toEqual([]);
  });

  it('refuses a metal that is not on the list and shows no card', async () => {
    await open(withCall());
    await act(async () => { engine.says("Hi, I'm Ruby. What would you like to change?"); });
    const refused = await act(async () => engine.run('propose_request_edit', { field: 'metal', value: 'white gold' }));
    await settle();
    expect(refused).toMatchObject({ ok: false, error: 'Not on the metal list.' });
    expect((refused as { options: string[] }).options).toContain('18K White Gold (nickel)');
    expect(screen.queryByRole('button', { name: 'Yes, add it' })).toBeNull();
  });

  it('Yes stores the edit and its one change, the line shows was -> now, and Ruby is told', async () => {
    await open(withCall());
    await act(async () => { engine.says("Hi, I'm Ruby. What would you like to change?"); });
    await act(async () => engine.run('propose_request_edit', { field: 'weight', value: '8' }));
    await settle();
    await press('Yes, add it');
    expect(stored().edits).toEqual({ weightAsked: '8 g (+/- 10%)' });
    expect(stored().changes.map((c: { text: string }) => c.text)).toEqual(['Weight: 6 g (+/- 10%) -> 8 g (+/- 10%)']);
    expect(screen.getByRole('button', { name: 'Change weight: 8 g (+/- 10%), was 6 g (+/- 10%)' })).toBeTruthy();
    expect(engine.notes.some((n) => /changed their request\. Weight: 6 g/.test(n))).toBe(true);
    expect(engine.notes.some((n) => /Change 1 was added/.test(n))).toBe(false);
  });

  it('proposes dimensions as any text and a piece type from the list; Yes stores each as was -> now', async () => {
    await open(withCall());
    await act(async () => { engine.says("Hi, I'm Ruby. What would you like to change?"); });
    await act(async () => engine.run('propose_request_edit', { field: 'dimensions', value: 'US 8, band 2 mm wide' }));
    await settle();
    expect(screen.getByText('Dimensions: US 8, band 2 mm wide (added)?')).toBeTruthy();
    await press('Yes, add it');
    expect(stored().edits).toEqual({ dimensions: 'US 8, band 2 mm wide' });
    expect(screen.getByRole('button', { name: 'Change dimensions: US 8, band 2 mm wide' })).toBeTruthy();

    expect(await act(async () => engine.run('propose_request_edit', { field: 'piece', value: 'tiara' }))).toMatchObject({ ok: false, error: 'Not on the piece list.' });
    await act(async () => engine.run('propose_request_edit', { field: 'piece', value: 'Necklace' }));
    await settle();
    expect(screen.getByText('Piece: Ring → Necklace?')).toBeTruthy();
    await press('Yes, add it');
    expect(stored().edits).toEqual({ dimensions: 'US 8, band 2 mm wide', pieceType: 'Necklace' });
    expect(screen.getByRole('button', { name: 'Change piece: Necklace, was Ring' })).toBeTruthy();
  });
});
