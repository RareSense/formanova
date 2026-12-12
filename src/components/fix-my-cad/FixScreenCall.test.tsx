/**
 * The Ruby call on the Improve My CAD screen, with a fake call engine: her tools
 * only show, a spoken or typed "yes" adds nothing, and without a call the
 * typed guide is there.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { forwardRef, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { startImproveFromVersion } from '@/lib/cad-versions-api';
import type { ToolRunner } from '@/lib/ruby-call/delegation';
import type { CallCallbacks, StartOptions, WebRTCCall } from '@/lib/ruby-call/webrtc-call';
import { MemoryRouter } from 'react-router-dom';
import { FixScreen, type FixScreenProps } from './FixScreen';
import { STILL_MS } from './FixStage';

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
const BASIC = ['circle', 'arrow', 'point', 'text', 'undo'];
const ALL = [...BASIC, 'colour', 'pen', 'thick', 'eraser'];
const props = (fail = false): FixScreenProps => ({
  userId: 'u1',
  assetId: 'a1',
  glbUrl: '/ring.glb',
  versionName: 'V1',
  jewelryType: 'ring',
  facts: { words: 'a pear ring', pieceType: 'Ring', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  inputs: { status: 'ready', photos: ['data:image/png;base64,orig'] },
  onClose,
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
/** Lets the piece stand still long enough for the screen to hold the view. */
const stop = async () => { await act(async () => { await new Promise((r) => setTimeout(r, STILL_MS + 60)); }); };
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
/** How many changes are in the saved draft. */
const changes = () => JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1') ?? '{"changes":[]}').changes.length;

beforeEach(() => {
  onClose = vi.fn();
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,view');
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('Improve My CAD on the call', () => {
  // Owner 2026-12-10: the sales card at once, Ruby introduces the call and ASKS; nothing opens by itself.
  it('opens at once on the call card alone: no 3D, no tools, no explainer text; Ruby asks and the 3D view opens on yes', async () => {
    await open(false, false);
    expect(engine.start).toHaveBeenCalledOnce();
    expect(screen.getByText(/^00:0\d$/)).toBeTruthy();
    for (const name of ['Mute', 'Captions', 'Chat', 'End call', 'Close Revise My CAD']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Language' })).toBeTruthy();
    expect(screen.queryByRole('toolbar', { name: 'Drawing tools' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Your piece' })).toBeNull();
    await act(async () => { engine.says('ruby', "Hi, I'm Ruby. On this call I'll get to know what you'd like changed. Shall I open the 3D view so you can look at it?"); });
    await stop();
    // Nothing opened by itself, however long it waits.
    expect(screen.queryByRole('toolbar', { name: 'Drawing tools' })).toBeNull();
    expect(screen.getByLabelText('Live captions').textContent).toMatch(/Shall I open the 3D view/);
    expect(await tool('get_screen')).toMatchObject({ view_open: false, captions_on: true });
    await press('Yes, open 3D');
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toBeTruthy();
    expect(engine.notes).toContain('[Screen] The user tapped Yes, open 3D. The 3D view is open now.');
    expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  }, 15000);

  // A customer on 2026-12-12: Ruby said "it's open" without opening it, and her Yes button had gone. A plain button stays.
  it('keeps an Open 3D view button while the view is closed on a live call, even when Ruby is not asking', async () => {
    await open(false, false);
    await act(async () => { engine.says('ruby', "Alright, hold on, opening it now. Okay, it's open. What would you like changed?"); });
    await stop();
    expect(screen.queryByRole('button', { name: 'Yes, open 3D' })).toBeNull();
    await press('Open 3D view');
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toBeTruthy();
    expect(engine.notes).toContain('[Screen] The user tapped Open 3D view. The 3D view is open now.');
    expect(screen.queryByRole('button', { name: 'Open 3D view' })).toBeNull();
  }, 15000);

  // Seen on the v7 shots: while the version loads (call not dialled yet), the card showed the old typed explainer.
  it('shows no explainer text on the card while the call waits to start', async () => {
    const p = props();
    render(<MemoryRouter><FixScreen {...p} voice={{ ...p.voice, ready: false }} /></MemoryRouter>);
    await settle();
    expect(screen.getByRole('combobox', { name: 'Language' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/This is your ring|Turn it to the part/);
    expect(screen.queryByRole('button', { name: 'Add a picture' })).toBeNull();
  });

  it('opens the 3D view when Ruby opens it after their spoken yes', async () => {
    await open(false, false);
    expect(await tool('open_3d_view')).toMatchObject({ ok: true, view_open: true });
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Your piece' })).toBeTruthy();
  });

  it('turns captions off and on when Ruby is asked to', async () => {
    await open(false, false);
    await act(async () => { engine.says('ruby', 'Hello there.'); });
    expect(await tool('set_captions', { on: false })).toMatchObject({ ok: true, captions_on: false });
    expect(screen.queryByLabelText('Live captions')).toBeNull();
    expect(await tool('set_captions', { on: true })).toMatchObject({ ok: true, captions_on: true });
    expect(screen.getByLabelText('Live captions')).toBeTruthy();
  });

  it('tells Ruby when the user picks another language', async () => {
    await open(false, false);
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Language' }), { key: 'Enter' });
    await act(async () => { fireEvent.click(screen.getAllByRole('option').find((o) => o.textContent !== 'English')!); });
    expect(engine.notes.some((n) => /^\[Screen\] The user picked \S.* as the call language\./.test(n))).toBe(true);
  });

  // Owner 2026-12-10: when the call ends, the 3D view closes too and they are back on the CAD page.
  it('closes the screen when the call ends, by End or by Ruby hanging up', async () => {
    await open();
    await press('End call');
    expect(onClose).toHaveBeenCalledOnce();
    cleanup();
    const view = await open();
    expect(await tool('end_call', { reason: 'bye' })).toMatchObject({ ok: true, ending: true });
    expect(engine.endAfterGoodbye).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(2);
    // Back on the CAD page (the route unmounts the screen): no overlay left, the page scrolls again.
    view.unmount();
    expect(document.querySelector('[data-fix-screen]')).toBeNull();
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('asks once in a popup before End with changes not submitted (sending off: says so); OK then ends, changes kept', async () => {
    await open();
    await tool('propose_change', { text: 'thinner band' });
    await press('Yes, add it');
    await settle();
    await press('End call');
    expect(onClose).not.toHaveBeenCalled();
    const popup = screen.getByTestId('end-submit-popup');
    expect(popup.textContent).toMatch(/Submit your changes\?/);
    expect(popup.textContent).toMatch(/Submitting is not open yet/);
    expect(engine.notes.some((n) => n.includes('ending the call with 1 change not submitted'))).toBe(true);
    await press('OK');
    await settle();
    expect(onClose).toHaveBeenCalledOnce();
    expect(changes()).toBe(1);
  });

  // Owner 2026-12-10: every marked picture shows in the chat as their bubble, with a comment, delete + Undo, enlarge.
  it('shows a marked picture in the chat with a comment box that reaches Ruby, and Delete with Undo', async () => {
    await open();
    expect(await tool('hold_this_view')).toMatchObject({ ok: true });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { left: 0, top: 0, width: 300, height: 150, right: 300, bottom: 150, x: 0, y: 0, toJSON: () => ({}) } as DOMRect,
    );
    const surface = screen.getByTestId('mark-surface');
    const at = (kind: string, x: number, y: number) => fireEvent(surface, new MouseEvent(kind, { bubbles: true, clientX: x, clientY: y }));
    at('pointerdown', 10, 10); at('pointermove', 100, 80); at('pointerup', 100, 80);
    await settle();
    expect(engine.notes).toContain('[Screen] The user drew a mark. You cannot see it; ask what is wrong there.');
    await tool('propose_change', { text: 'thinner band here' });
    await press('Yes, add it');
    await settle();
    const box = screen.getByLabelText('Comment on marked picture 1');
    fireEvent.change(box, { target: { value: 'left side only' } });
    fireEvent.blur(box);
    await settle();
    expect(engine.notes).toContain('[Screen] The user wrote a comment on marked picture 1: "left side only".');
    expect(JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1')!).changes[0].note).toBe('left side only');
    await press('See marked picture 1 big');
    expect(screen.getByRole('dialog', { name: 'Marked picture 1' })).toBeTruthy();
    await press('Close the big picture');
    await press('Delete marked picture 1');
    await settle();
    expect(changes()).toBe(0);
    await press('Undo delete');
    await settle();
    expect(changes()).toBe(1);
    expect(screen.getByLabelText('Comment on marked picture 1')).toBeTruthy();
    // The same by voice: Ruby shows it big, closes it, deletes it (Undo stays on screen).
    expect(await tool('screen_action', { action: 'enlarge_mark', number: 1 })).toMatchObject({ ok: true });
    expect(screen.getByRole('dialog', { name: 'Marked picture 1' })).toBeTruthy();
    expect(await tool('screen_action', { action: 'close_big_picture', number: null })).toMatchObject({ ok: true });
    expect(await tool('screen_action', { action: 'delete_mark', number: 1 })).toMatchObject({ ok: true, changes_count: 0 });
    expect(screen.getByRole('button', { name: 'Undo delete' })).toBeTruthy();
  });

  // Owner 2026-12-10: "if they say close ... can she do that?" Simple screen actions by voice, each confirmed by the page.
  it('does the simple screen actions they ask for and says when one did not happen', async () => {
    await open();
    expect(await tool('screen_action', { action: 'close_panel', number: null })).toMatchObject({ ok: false, error: 'No panel is open.' });
    await tool('open_my_request');
    expect(await tool('screen_action', { action: 'close_panel', number: null })).toMatchObject({ ok: true, open_sheet: null });
    await stop();
    expect(await tool('screen_action', { action: 'pick_text', number: null })).toMatchObject({ ok: true, view_held: true });
    expect(screen.getByRole('button', { name: 'Text' }).getAttribute('aria-pressed')).toBe('true');
    expect(await tool('screen_action', { action: 'colour_red', number: null })).toMatchObject({ ok: true, tools_visible: ALL });
    expect(screen.getByRole('button', { name: 'Red' }).getAttribute('aria-pressed')).toBe('true');
    expect(await tool('screen_action', { action: 'undo_mark', number: null })).toMatchObject({ ok: false });
    expect(await tool('screen_action', { action: 'close_picture', number: null })).toMatchObject({ ok: true, view_held: false });
    expect(await tool('screen_action', { action: 'enlarge_mark', number: 1 })).toMatchObject({ ok: false });
    expect(await tool('screen_action', { action: 'close_3d_view', number: null })).toMatchObject({ ok: true, view_open: false });
    expect(screen.queryByRole('toolbar', { name: 'Drawing tools' })).toBeNull();
    expect(await tool('set_language', { code: 'zz' })).toMatchObject({ ok: false });
    expect(await tool('set_language', { code: 'fr' })).toMatchObject({ ok: true });
    expect(screen.getByRole('combobox', { name: 'Language' }).textContent).not.toBe('English');
    expect(changes()).toBe(0);
  });

  it('marks one of their photos removed (nothing deleted), tells Ruby, and Undo puts it back', async () => {
    await open();
    await press('Remove photo 1');
    await settle();
    expect(JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1')!).removedPhotos).toEqual([0]);
    expect(engine.notes).toContain('[Screen] The user marked their photo 1 as removed: it will not be used. Nothing was deleted.');
    expect(screen.getByRole('button', { name: 'Open your photo 1' })).toBeTruthy();
    await press('Undo remove photo 1');
    await settle();
    expect(JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1')!).removedPhotos).toEqual([]);
  });

  it('opens each panel only when Ruby opens it, and the user can close it', async () => {
    await open();
    expect(await tool('show_drawing_tools')).toMatchObject({ ok: true, tools_visible: BASIC });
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
    expect(within(mine).queryByRole('button', { name: 'Submit my changes' })).toBeNull();
    await press('Close');
    expect(await tool('open_send_confirm')).toMatchObject({ ok: true, open_sheet: 'send', sent: false });
    // Owner 2026-12-11: the send step is a card in her chat, not a panel.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(screen.getByTestId('fix-chat')).getByTestId('submit-card')).toBeTruthy();
  });

  it('shows tools only when asked and reports the real screen', async () => {
    await open();
    expect(await tool('get_screen')).toMatchObject({ ok: true, tools_visible: BASIC, changes_count: 0 });
    expect(await tool('show_extra_tool', { tool: 'eraser' })).toMatchObject({ ok: true, tools_visible: ALL });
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

  it('drops an untapped card when the call ends, and the screen closes with it', async () => {
    await open();
    await tool('propose_change', { text: 'thinner band' });
    await press('End call');
    expect(screen.queryByRole('button', { name: 'Yes, add it' })).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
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
    await press('OK');
    await settle();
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
