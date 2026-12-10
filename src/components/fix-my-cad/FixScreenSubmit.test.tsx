/**
 * Submitting on the call, sending switched on (owner 2026-12-11): the submit step
 * is only a card in Ruby's chat (count, live cost, Yes, submit / Not now); ending
 * with unsent changes asks in a small popup (Revise / No thanks) through the same
 * path; after a submit the chat says "Submitted. Your CAD is in the queue.", Ruby
 * is told, and the draft is cleared so the button no longer says Draft.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { hasLocalDraft } from '@/lib/fix-my-cad/storage';
import { forwardRef, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startImproveFromVersion } from '@/lib/cad-versions-api';
import type { ToolRunner } from '@/lib/ruby-call/delegation';
import type { CallCallbacks, StartOptions, WebRTCCall } from '@/lib/ruby-call/webrtc-call';
import { MemoryRouter } from 'react-router-dom';
import { FixScreen, type FixScreenProps } from './FixScreen';

// Each test mounts the whole screen; slow on a busy full run.
vi.setConfig({ testTimeout: 15_000 });
vi.mock('@/components/text-to-cad/CADCanvas', () => ({
  default: forwardRef(function Canvas({ onModelReady }: { onModelReady?: () => void }, _ref) {
    useEffect(() => { onModelReady?.(); }, [onModelReady]);
    return <canvas />;
  }),
}));
vi.mock('@/lib/gpu-detect', () => ({ getRefractionSupport: () => ({ safe: false }), recordRefractionCrash: vi.fn() }));
vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/cad-versions-api', () => ({ startImproveFromVersion: vi.fn() }));
vi.mock('@/lib/fix-my-cad/draft-api', async (original) => ({
  ...(await original<typeof import('@/lib/fix-my-cad/draft-api')>()),
  reference: vi.fn(async () => ({ asset_id: 'pic', sha256: 'x' })),
}));
const preflight = vi.hoisted(() => vi.fn(async (_workflow: string) => true));
vi.mock('@/hooks/use-credit-preflight', () => ({ useCreditPreflight: () => ({ checkCredits: preflight, checking: false }) }));
vi.mock('@/lib/fix-my-cad/pictures', () => ({ composePicture: vi.fn(async () => 'data:image/jpeg;base64,marked'), fileToPicture: vi.fn(async () => null) }));
const saved = vi.hoisted(() => vi.fn(async (_owner: string, _record: Record<string, unknown>) => true));
vi.mock('@/lib/fix-my-cad/call-record', async (original) => ({
  ...(await original<typeof import('@/lib/fix-my-cad/call-record')>()),
  saveFixCall: saved, saveFixCallOnPageHide: vi.fn(), retryFixCalls: vi.fn(async () => 0),
}));

let engine: ReturnType<typeof fakeEngine>;
function fakeEngine(callbacks: CallCallbacks, fail = false) {
  const turns: { role: 'client' | 'ruby'; text: string; start_ms: null; end_ms: null }[] = [];
  const fake = {
    callbacks,
    run: null as unknown as ToolRunner,
    notes: [] as string[],
    typed: [] as string[],
    start: vi.fn(async (options: StartOptions) => {
      fake.run = options.runTool!;
      if (fail) { callbacks.onError?.('mic_denied'); callbacks.onEnded?.({ turns: [], reason: 'error' }); return; }
      callbacks.onState?.('live');
    }),
    appendInstruction: (text: string) => { fake.notes.push(text); return true; },
    sendUserText: (text: string) => { fake.typed.push(text); return true; },
    toggleMute: vi.fn(),
    end: vi.fn(async () => { callbacks.onEnded?.({ turns: [], reason: 'user' }); }),
    endAfterGoodbye: vi.fn(() => { callbacks.onEnded?.({ turns: [], reason: 'ruby_closed' }); }),
    says: (role: 'client' | 'ruby', text: string) => {
      turns.push({ role, text, start_ms: null, end_ms: null });
      callbacks.onTranscript?.([...turns]);
    },
  };
  return fake;
}

let onClose = vi.fn();
const props = (fail = false): FixScreenProps => ({
  userId: 'u1',
  assetId: 'a1',
  glbUrl: '/ring.glb',
  versionName: 'V1',
  jewelryType: 'ring',
  facts: { words: 'a pear ring', pieceType: 'Ring', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  inputs: { status: 'ready', photos: ['data:image/png;base64,orig'] },
  onClose,
  send: {
    workflow: 'ring_cad_improve', priceCredits: 140, creditsAvailable: 300, improvable: true, unavailableReason: null, onStarted: vi.fn(),
  },
  voice: {
    ready: true, version: { improvable: true }, priceCredits: 140, creditsAvailable: 300,
    createCall: (callbacks) => { engine = fakeEngine(callbacks, fail); return engine as unknown as WebRTCCall; },
  },
});

const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 80)); }); };
/** Opens the screen; with `view`, Ruby has opened the 3D view (after their yes). */
const open = async (fail = false, view = true) => {
  const rendered = render(<MemoryRouter><FixScreen {...props(fail)} /></MemoryRouter>);
  // Twice: act applies the loaded draft at its end, and only then is the call started.
  await settle();
  await settle();
  if (view && !fail) await tool('open_3d_view');
  return rendered;
};
const tool = async (name: string, args: Record<string, unknown> = {}) => {
  let result: unknown;
  // The screen change is applied when this act ends, before the tool reads the screen back (as in a browser).
  await act(async () => { result = engine.run(name, args); });
  await settle();
  return result as Promise<Record<string, unknown>>;
};
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
/** How many changes are in the saved draft. */
const changes = () => JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1') ?? '{"changes":[]}').changes.length;

beforeEach(() => {
  onClose = vi.fn();
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,view');
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

/** One change added the normal way on the call: her card, their tap. */
const addOne = async () => {
  await tool('propose_change', { text: 'thinner band' });
  await press('Yes, add it');
  await settle();
};
const card = () => within(screen.getByTestId('fix-chat')).getByTestId('submit-card');
const popup = () => screen.getByTestId('end-submit-popup');

describe('submitting on the call', () => {
  it('shows the submit step only as a card in her chat: count, live cost, Yes, submit / Not now; nothing charged before the tap', async () => {
    await open();
    await addOne();
    expect(await tool('open_send_confirm')).toMatchObject({ ok: true, sending_available: true });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(card().textContent).toMatch(/This revision · 140 credits/);
    expect(within(card()).getByRole('button', { name: 'Yes, submit' })).toBeTruthy();
    expect(within(card()).getByRole('button', { name: 'Not now' })).toBeTruthy();
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    await press('Not now');
    expect(screen.queryByTestId('submit-card')).toBeNull();
    expect(engine.notes.some((n) => n.includes('tapped Not now'))).toBe(true);
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    expect(changes()).toBe(1);
  });

  it('after Yes, submit the chat says "Submitted. Your CAD is in the queue.", Ruby is told to say it, and Draft is cleared', async () => {
    vi.mocked(startImproveFromVersion).mockResolvedValue({ workflow_id: 'wf_1' });
    await open();
    await addOne();
    expect(hasLocalDraft('u1', 'a1')).toBe(true);
    await tool('open_send_confirm');
    await press('Yes, submit');
    await settle();
    expect(startImproveFromVersion).toHaveBeenCalledOnce();
    expect(card().textContent).toBe('Submitted. Your CAD is in the queue.');
    expect(engine.notes.some((n) => n.includes('Submitted. Your CAD is in the queue.'))).toBe(true);
    expect(screen.getByTestId('fix-chat').textContent).not.toMatch(/improved CAD/i);
    expect(hasLocalDraft('u1', 'a1')).toBe(false);
    act(() => { engine.says('client', 'thanks'); });
    // Nothing unsent is left: End asks nothing and the screen closes.
    await press('End call');
    await settle();
    expect(screen.queryByTestId('end-submit-popup')).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    // The saved call is linked to the improve run and still holds the submitted changes (the draft was cleared).
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const rec = saved.mock.calls.at(-1)![1];
    expect(rec.improve_workflow_id).toBe('wf_1');
    expect((rec.changes as unknown[]).length).toBe(1);
  });

  it('End with unsent changes shows the popup (cost, Revise / No thanks); Revise submits through the same path', async () => {
    vi.mocked(startImproveFromVersion).mockResolvedValue({ workflow_id: 'wf_2' });
    await open();
    await addOne();
    await press('End call');
    expect(onClose).not.toHaveBeenCalled();
    expect(engine.end).not.toHaveBeenCalled();
    expect(popup().textContent).toMatch(/Submit your changes\?/);
    expect(popup().textContent).toMatch(/This revision · 140 credits/);
    const buttons = within(popup()).getAllByRole('button').filter((b) => /Revise|No thanks/.test(b.textContent ?? ''));
    expect(buttons.map((b) => b.textContent)).toEqual(['Revise', 'No thanks']);
    expect(buttons[0].className).toContain('h-14');
    expect(buttons[1].className).toContain('h-14');
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    await press('Revise');
    await settle();
    expect(preflight).toHaveBeenCalledWith('ring_cad_improve', 1);
    expect(startImproveFromVersion).toHaveBeenCalledOnce();
    expect(popup().textContent).toMatch(/Submitted\. Your CAD is in the queue\./);
    expect(hasLocalDraft('u1', 'a1')).toBe(false);
    await press('Done');
    await settle();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('No thanks closes and ends the call; nothing is sent and the changes stay as a Draft', async () => {
    await open();
    await addOne();
    await press('End call');
    await press('No thanks');
    await settle();
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    expect(engine.end).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
    expect(changes()).toBe(1);
    expect(hasLocalDraft('u1', 'a1')).toBe(true);
  });

  it('X (Close) with unsent changes asks first; with none it closes at once', async () => {
    await open();
    await press('Close Revise My CAD');
    expect(screen.queryByTestId('end-submit-popup')).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('X (Close) with unsent changes shows the popup before closing', async () => {
    await open();
    await addOne();
    await press('Close Revise My CAD');
    expect(onClose).not.toHaveBeenCalled();
    expect(popup()).toBeTruthy();
  });

  it('her goodbye with unsent changes shows the popup instead of closing', async () => {
    await open();
    await addOne();
    await act(async () => { engine.endAfterGoodbye(); });
    await settle();
    expect(onClose).not.toHaveBeenCalled();
    expect(popup()).toBeTruthy();
    await press('No thanks');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
