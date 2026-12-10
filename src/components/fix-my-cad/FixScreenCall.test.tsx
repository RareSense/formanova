/**
 * The Ruby call on the Improve My CAD screen, with a fake call engine: her tools
 * only show, a spoken or typed "yes" adds nothing, and without a call the
 * typed guide is there.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { forwardRef, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { startImproveFromVersion } from '@/lib/cad-versions-api';
import type { ToolRunner } from '@/lib/ruby-call/delegation';
import type { CallCallbacks, StartOptions, WebRTCCall } from '@/lib/ruby-call/webrtc-call';
import { FixScreen, type FixScreenProps } from './FixScreen';
import { STILL_MS } from './FixStage';

vi.mock('@/components/text-to-cad/CADCanvas', () => ({
  default: forwardRef(function Canvas({ onModelReady }: { onModelReady?: () => void }, _ref) {
    useEffect(() => { onModelReady?.(); }, [onModelReady]);
    return <canvas />;
  }),
}));
vi.mock('@/lib/gpu-detect', () => ({ getRefractionSupport: () => ({ safe: false }), recordRefractionCrash: vi.fn() }));
vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/cad-versions-api', () => ({ startImproveFromVersion: vi.fn() }));
vi.mock('@/lib/fix-my-cad/pictures', () => ({ composePicture: vi.fn(async () => null), fileToPicture: vi.fn(async () => null) }));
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
    says: (role: 'client' | 'ruby', text: string) => {
      turns.push({ role, text, start_ms: null, end_ms: null });
      callbacks.onTranscript?.([...turns]);
    },
  };
  return fake;
}

const props = (fail = false): FixScreenProps => ({
  userId: 'u1',
  assetId: 'a1',
  glbUrl: '/ring.glb',
  versionName: 'V1',
  jewelryType: 'ring',
  facts: { words: 'a pear ring', pieceType: 'Ring', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  inputs: { status: 'ready', photos: ['data:image/png;base64,orig'] },
  onClose: vi.fn(),
  voice: {
    ready: true, language: 'en', version: { improvable: true }, priceCredits: 140, creditsAvailable: 300,
    createCall: (callbacks) => { engine = fakeEngine(callbacks, fail); return engine as unknown as WebRTCCall; },
  },
});

const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 80)); }); };
const open = async (fail = false) => {
  const view = render(<FixScreen {...props(fail)} />);
  // Twice: act applies the loaded draft at its end, and only then is the call started.
  await settle();
  await settle();
  return view;
};
const tool = async (name: string, args: Record<string, unknown> = {}) => {
  let result: unknown;
  // The screen change is applied when this act ends, before the tool reads the screen back (as in a browser).
  await act(async () => { result = engine.run(name, args); });
  await settle();
  return result as Promise<Record<string, unknown>>;
};
/** Lets the piece stand still long enough for the screen to hold the view. */
const stop = async () => { await act(async () => { await new Promise((r) => setTimeout(r, STILL_MS + 60)); }); };
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
/** How many changes are in the saved draft. */
const changes = () => JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1') ?? '{"changes":[]}').changes.length;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,view');
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('Improve My CAD on the call', () => {
  it('opens straight on the call with only the piece, the drawing tools and the call bar', async () => {
    await open();
    expect(engine.start).toHaveBeenCalledOnce();
    expect(screen.getByText(/^Ruby · AI · 00:0\d$/)).toBeTruthy();
    for (const name of ['Mute', 'End call', 'Say it', 'Close Improve My CAD']) expect(screen.getByRole('button', { name })).toBeTruthy();
    // Owner 2026-12-10: first only Ruby's card while she says what the call is for, then the piece with the chat.
    expect(screen.queryByRole('toolbar', { name: 'Drawing tools' })).toBeNull();
    await act(async () => { engine.says('ruby', "Hi, I'm FormaNova's AI assistant. On this call we will look at your ring together."); });
    expect(screen.getByText(/On this call we will look at your ring together/)).toBeTruthy();
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    for (const name of [/my request/i, /my changes/i, /send my changes/i, /let me show you/i, /mark this view|freeze/i]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    // The first render in this file loads every module: slow on a busy full run.
  }, 15000);

  it('opens each panel only when Ruby opens it, and the user can close it', async () => {
    await open();
    expect(await tool('show_drawing_tools')).toMatchObject({ ok: true, tools_visible: ['circle', 'arrow', 'point', 'undo'] });
    expect(await tool('hold_this_view')).toMatchObject({ ok: true, view_held: true, tools_enabled: true, you_can_see_it: false });
    expect(screen.getByTestId('mark-surface')).toBeTruthy();
    await press('Close drawing tools');
    expect(screen.queryByTestId('mark-surface')).toBeNull();
    expect(engine.notes).toContain('[Screen] The user closed the drawing tools.');
    expect(await tool('open_my_request')).toMatchObject({ ok: true, open_sheet: 'request' });
    await press('Close');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await tool('show_image_upload')).toMatchObject({ ok: true, open_sheet: 'request', uploaded: false });
    await press('Close');
    expect(await tool('open_my_changes')).toMatchObject({ ok: false, changes_count: 0 });
    await tool('propose_change', { text: 'thinner band' });
    await press('Yes, add it');
    await settle();
    expect(await tool('open_my_changes')).toMatchObject({ ok: true, open_sheet: 'changes', changes_count: 1 });
    const mine = screen.getByRole('dialog', { name: 'My changes' });
    // On the call the send step is Ruby's to open, never a button of its own.
    expect(within(mine).queryByRole('button', { name: 'Send my changes' })).toBeNull();
    expect(await tool('open_send_confirm')).toMatchObject({ ok: true, open_sheet: 'send', sent: false });
    expect(screen.getByRole('dialog', { name: 'Send my changes' })).toBeTruthy();
  });

  it('shows tools only when asked and reports the real screen', async () => {
    await open();
    expect(await tool('get_screen')).toMatchObject({ ok: true, tools_visible: ['circle', 'arrow', 'point', 'undo'], changes_count: 0 });
    expect(await tool('show_extra_tool', { tool: 'eraser' })).toMatchObject({
      ok: true, tools_visible: ['circle', 'arrow', 'point', 'undo', 'colour', 'pen', 'text', 'thick', 'eraser'],
    });
    expect(screen.getByRole('button', { name: 'Eraser' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('reports greyed tools while the piece turns and usable ones once it stops', async () => {
    await open();
    fireEvent(screen.getByTestId('fix-stage'), new MouseEvent('pointerdown', { bubbles: true }));
    expect(await tool('get_screen')).toMatchObject({ ok: true, tools_enabled: false, view_held: false });
    fireEvent(window, new MouseEvent('pointerup'));
    await stop();
    expect(await tool('get_screen')).toMatchObject({ ok: true, tools_enabled: true, view_held: false });
  });

  it('holds the view while it turns too, and never throws away marks that are not added', async () => {
    await open();
    expect(await tool('hold_this_view')).toMatchObject({ ok: true, view_held: true });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { left: 0, top: 0, width: 300, height: 150, right: 300, bottom: 150, x: 0, y: 0, toJSON: () => ({}) } as DOMRect,
    );
    const surface = screen.getByTestId('mark-surface');
    const at = (kind: string, x: number, y: number) => fireEvent(surface, new MouseEvent(kind, { bubbles: true, clientX: x, clientY: y }));
    at('pointerdown', 10, 10); at('pointermove', 100, 80); at('pointerup', 100, 80);
    await settle();
    expect(await tool('hold_this_view')).toMatchObject({ ok: false, view_held: true, error: expect.stringMatching(/not added yet/) });
    expect(await tool('show_view', { view: 'top' })).toMatchObject({ ok: false });
    expect(screen.getByTestId('mark-surface').querySelectorAll('[data-mark]')).toHaveLength(1);
    expect(changes()).toBe(0);
  });

  it('swaps a view caught mid-turn for the settled one while nothing is drawn on it', async () => {
    await open();
    fireEvent(screen.getByTestId('fix-stage'), new MouseEvent('pointerdown', { bubbles: true }));
    vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockReturnValue('data:image/jpeg;base64,midturn');
    expect(await tool('hold_this_view')).toMatchObject({ ok: true, view_held: true });
    const picture = () => (screen.getByAltText('The picture you are marking') as HTMLImageElement).src;
    expect(picture()).toBe('data:image/jpeg;base64,midturn');
    vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockReturnValue('data:image/jpeg;base64,settled');
    fireEvent(window, new MouseEvent('pointerup'));
    await stop();
    expect(picture()).toBe('data:image/jpeg;base64,settled');
  });

  it('says it could not when the 3D view cannot be turned', async () => {
    await open();
    expect(await tool('show_view', { view: 'top' })).toMatchObject({ ok: false });
  });

  it('adds a proposed change only on a tap, never on a spoken or typed yes', async () => {
    await open();
    expect(await tool('propose_change', { text: 'thinner band' })).toMatchObject({ added: false, awaiting_tap: true, changes_count: 0 });
    await act(async () => { engine.says('client', 'Yes.'); });
    fireEvent.change(screen.getByLabelText('Type to the guide'), { target: { value: 'yes' } });
    await press('Say it');
    expect(engine.typed).toEqual(['yes']);
    expect(changes()).toBe(0);
    await press('Yes, add it');
    await settle();
    expect(changes()).toBe(1);
    expect(engine.notes).toContain('[Screen] The user tapped Yes. Change 1 was added.');
  });

  it('refuses a card with a number nobody gave, and accepts the number the user said', async () => {
    await open();
    expect(await tool('propose_change', { text: 'make the band 2 mm' })).toMatchObject({ ok: false });
    expect(screen.queryByRole('button', { name: 'Yes, add it' })).toBeNull();
    await act(async () => { engine.says('client', 'Make the band 2 mm.'); });
    expect(await tool('propose_change', { text: 'make the band 2 mm' })).toMatchObject({ ok: true, awaiting_tap: true });
  });

  it('drops an untapped card when the call ends', async () => {
    await open();
    await tool('propose_change', { text: 'thinner band' });
    await press('End call');
    await press('Call Ruby');
    await settle();
    expect(screen.queryByRole('button', { name: 'Yes, add it' })).toBeNull();
  });

  it('adds nothing on No', async () => {
    await open();
    await tool('propose_change', { text: 'thinner band' });
    await press('No');
    expect(changes()).toBe(0);
    expect(engine.notes).toContain('[Screen] The user tapped No. Nothing was added.');
  });

  it('never starts a paid run or a request of its own', async () => {
    await open();
    for (const name of ['open_my_request', 'show_image_upload', 'open_send_confirm', 'send', 'add_change']) await tool(name);
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    // Reading and saving the unsent draft is all the screen may ask the server.
    for (const [url, init] of vi.mocked(authenticatedFetch).mock.calls) {
      expect([url, init?.method ?? 'GET']).toEqual(['/api/assets/a1', expect.stringMatching(/^(GET|PATCH)$/)]);
    }
  });

  it('corrects an invented weight and shows the truth on screen', async () => {
    await open();
    await act(async () => { engine.says('ruby', 'It weighs about 6 grams.'); });
    expect(engine.notes.some((n) => n.includes('not in your facts'))).toBe(true);
    expect(screen.getByText('Weight: not available for this piece')).toBeTruthy();
  });

  it('turns to typing with Ruby when the microphone is refused', async () => {
    await open(true);
    expect(screen.getByText('Microphone not allowed. Type to Ruby.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Call Ruby' })).toBeTruthy();
  });

  it('saves the call with what was said and typed, tagged cad_fix', async () => {
    await open();
    await act(async () => { engine.says('ruby', 'What is not right?'); });
    fireEvent.change(screen.getByLabelText('Type to the guide'), { target: { value: 'the band' } });
    await press('Say it');
    await tool('propose_change', { text: 'thinner band' });
    await press('Yes, add it');
    await settle();
    await press('End call');
    expect(saved).toHaveBeenCalledOnce();
    expect(saved.mock.calls[0][0]).toBe('u1');
    expect(saved.mock.calls[0][1]).toMatchObject({
      purpose: 'cad_fix', cad_asset_id: 'a1', mode: 'voice',
      turns: [{ role: 'ruby', text: 'What is not right?' }, { role: 'client', text: 'the band' }],
      changes: [{ n: 1, text: 'thinner band', added_in_this_call: true }],
    });
  });

  it('hangs up when the screen closes', async () => {
    const view = await open();
    view.unmount();
    expect(engine.end).toHaveBeenCalled();
  });
});
