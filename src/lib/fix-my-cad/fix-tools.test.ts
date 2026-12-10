import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { createFixTools, type FixScreenControls } from './fix-tools';

const state = {
  view_open: false, captions_on: true, draft_saved: true,
  tools_visible: [] as string[], tools_enabled: true, view_held: false, changes_count: 0, open_sheet: null, awaiting_tap: false, sent: false,
};
const controls = (over: Partial<FixScreenControls> = {}): FixScreenControls => ({
  read: () => state,
  openView: vi.fn(),
  setCaptions: vi.fn(),
  endCall: vi.fn(() => true),
  screenAction: vi.fn(() => ({ ok: true as const })),
  setLanguage: vi.fn((code: string) => (code === 'fr' ? { ok: true as const } : { ok: false as const, error: 'Not a language Ruby speaks.' })),
  showView: vi.fn(() => true),
  showDrawingTools: vi.fn(() => true),
  holdView: vi.fn(() => 'held' as const),
  showExtraTool: vi.fn(() => true),
  showReference: vi.fn(() => true),
  showImageUpload: vi.fn(),
  proposeChange: vi.fn(),
  proposeEdit: vi.fn((field, value) => (value === 'Copper'
    ? { ok: false as const, error: 'Not on the metal list.', options: ['14K Yellow Gold'] }
    : { ok: true as const, value, line: `Metal: 14K Yellow Gold -> ${value}` })),
  openRequest: vi.fn(() => ({ words: 'a ring' })),
  openSend: vi.fn(),
  openChanges: vi.fn(),
  rendered: vi.fn(async () => {}),
  ...over,
});

describe('fix tools', () => {
  it('runs a screen action only from the fixed list, with the picture number, and says when it did not happen', async () => {
    const screen = controls();
    const run = createFixTools(screen);
    expect((await run('screen_action', { action: 'submit' })).ok).toBe(false);
    expect((await run('screen_action', { action: 'add_change' })).ok).toBe(false);
    expect(screen.screenAction).not.toHaveBeenCalled();
    expect(await run('screen_action', { action: 'delete_mark', number: 2 })).toMatchObject({ ok: true, done: 'delete_mark' });
    expect(screen.screenAction).toHaveBeenCalledWith('delete_mark', 2);
    await run('screen_action', { action: 'close_panel', number: null });
    expect(screen.screenAction).toHaveBeenLastCalledWith('close_panel', null);
    const refusing = controls({ screenAction: vi.fn(() => ({ ok: false as const, error: 'No picture is open.' })) });
    expect(await createFixTools(refusing)('screen_action', { action: 'close_picture' })).toMatchObject({ ok: false, error: 'No picture is open.' });
    expect((await run('set_language', { code: 'FR' })).ok).toBe(true);
    expect(await run('set_language', { code: 'xx' })).toMatchObject({ ok: false, error: 'Not a language Ruby speaks.' });
  });

  // Owner 2026-12-10: Ruby asks before the 3D view opens, turns captions off when asked, and can hang up.
  it('opens the 3D view, sets captions and ends the call only through the screen', async () => {
    const screen = controls();
    const run = createFixTools(screen);
    expect(await run('open_3d_view', {})).toMatchObject({ ok: true, you_can_see_it: false });
    expect(screen.openView).toHaveBeenCalledOnce();
    expect((await run('set_captions', { on: 'no' })).ok).toBe(false);
    expect(await run('set_captions', { on: false })).toMatchObject({ ok: true });
    expect(screen.setCaptions).toHaveBeenCalledWith(false);
    expect(await run('end_call', { reason: 'bye' })).toMatchObject({ ok: true, ending: true });
    const typed = controls({ endCall: vi.fn(() => false) });
    expect((await createFixTools(typed)('end_call', {})).ok).toBe(false);
  });

  it.each(['add_change', 'send', 'send_fix', 'edit_request', 'remove_change', 'send_payment_link'])(
    'has no %s', async (name) => {
      expect(await createFixTools(controls())(name, {})).toEqual({ ok: false, error: `Unknown tool ${name}` });
    });

  it('shows only tools and views from the fixed lists', async () => {
    const screen = controls();
    const run = createFixTools(screen);
    expect((await run('show_extra_tool', { tool: 'measure' })).ok).toBe(false);
    expect((await run('show_view', { view: 'inside' })).ok).toBe(false);
    expect(screen.showExtraTool).not.toHaveBeenCalled();
    expect(screen.showView).not.toHaveBeenCalled();
    expect((await run('show_extra_tool', { tool: 'eraser' })).ok).toBe(true);
  });

  it('reads the screen after it rendered, and says so when something did not happen', async () => {
    const order: string[] = [];
    const screen = controls({
      rendered: async () => { order.push('rendered'); },
      read: () => { order.push('read'); return state; },
      showDrawingTools: () => false,
    });
    expect((await createFixTools(screen)('show_drawing_tools', {})).ok).toBe(false);
    expect(order).toEqual(['rendered', 'read']);
  });

  it('holds the view for drawing, never claims to see it, and never takes unsaved marks away', async () => {
    const held = await createFixTools(controls())('hold_this_view', {});
    expect(held).toMatchObject({ ok: true, you_can_see_it: false, changes_count: 0 });
    expect(String(held.say)).toMatch(/cannot see/i);
    const marked = controls({ holdView: vi.fn(() => 'unsaved_marks' as const) });
    expect(await createFixTools(marked)('hold_this_view', {})).toMatchObject({ ok: false, error: expect.stringMatching(/not added yet/) });
    const loading = controls({ holdView: vi.fn(() => 'loading' as const) });
    expect(await createFixTools(loading)('hold_this_view', {})).toMatchObject({ ok: false, error: 'The piece is still loading.' });
  });

  it('proposes a request edit only from the allowed fields and values, and never says it changed', async () => {
    const screen = controls();
    const run = createFixTools(screen);
    const shown = await run('propose_request_edit', { field: 'metal', value: '18K White Gold (nickel)' });
    expect(shown).toMatchObject({ ok: true, changed: false, added: false, card: 'Metal: 14K Yellow Gold -> 18K White Gold (nickel)' });
    expect(String(shown.say)).toMatch(/tap Yes or No/);
    expect(screen.proposeEdit).toHaveBeenCalledWith('metal', '18K White Gold (nickel)');
    expect(await run('propose_request_edit', { field: 'weight', value: '8' })).toMatchObject({ ok: true });
    expect(screen.proposeEdit).toHaveBeenLastCalledWith('weightAsked', '8');

    const refused = await run('propose_request_edit', { field: 'metal', value: 'Copper' });
    expect(refused).toMatchObject({ ok: false, error: 'Not on the metal list.', options: ['14K Yellow Gold'] });
    expect(await run('propose_request_edit', { field: 'piece', value: 'Necklace' })).toMatchObject({ ok: true });
    expect(screen.proposeEdit).toHaveBeenLastCalledWith('pieceType', 'Necklace');
    expect(await run('propose_request_edit', { field: 'dimensions', value: 'US 8' })).toMatchObject({ ok: true });
    expect(screen.proposeEdit).toHaveBeenLastCalledWith('dimensions', 'US 8');
    expect(await run('propose_request_edit', { field: 'size', value: 'US 8' })).toMatchObject({ ok: false });
    expect(await run('propose_request_edit', { field: 'constructor', value: 'x' })).toMatchObject({ ok: false });
    expect(screen.proposeEdit).toHaveBeenCalledTimes(5);
  });

  it('proposes without adding', async () => {
    const screen = controls();
    const out = await createFixTools(screen)('propose_change', { text: ' thinner band ' });
    expect(screen.proposeChange).toHaveBeenCalledWith('thinner band');
    expect(out).toMatchObject({ ok: true, added: false, changes_count: 0 });
  });

  it('never claims a send, and refuses the send step with no changes', async () => {
    const empty = controls();
    expect((await createFixTools(empty)('open_send_confirm', {})).ok).toBe(false);
    expect(empty.openSend).not.toHaveBeenCalled();
    const one = controls({ read: () => ({ ...state, changes_count: 1 }) });
    expect(await createFixTools(one)('open_send_confirm', {})).toMatchObject({ ok: true, sent: false, sending_available: false });
  });

  it('says sending is available only when the screen says so, and never that it was sent before it was', async () => {
    const one = controls({ read: () => ({ ...state, changes_count: 1 }), sendingAvailable: () => true });
    expect(await createFixTools(one)('open_send_confirm', {})).toMatchObject({ ok: true, sent: false, sending_available: true });
    expect(one.openSend).toHaveBeenCalled();
  });

  it('reports the real sent state in every result and refuses a second send step', async () => {
    const sent = controls({ read: () => ({ ...state, changes_count: 1, sent: true }), sendingAvailable: () => true });
    expect(await createFixTools(sent)('get_screen', {})).toMatchObject({ ok: true, sent: true });
    const again = await createFixTools(sent)('open_send_confirm', {});
    expect(again).toMatchObject({ ok: false, sent: true });
    expect(sent.openSend).not.toHaveBeenCalled();
  });

  it('opens My changes only to show them, and refuses it with none', async () => {
    const empty = controls();
    expect(await createFixTools(empty)('open_my_changes', {})).toMatchObject({ ok: false, changes_count: 0 });
    expect(empty.openChanges).not.toHaveBeenCalled();
    const one = controls({ read: () => ({ ...state, changes_count: 1 }) });
    expect(await createFixTools(one)('open_my_changes', {})).toMatchObject({ ok: true, changes_count: 1, sent: false });
    expect(one.openChanges).toHaveBeenCalledOnce();
    expect(one.openSend).not.toHaveBeenCalled();
  });

  it('cannot reach the paid improve call or the saved draft from the call code', () => {
    for (const file of ['fix-tools.ts', 'useFixCall.ts', 'fix-call-api.ts']) {
      const source = readFileSync(resolve(__dirname, file), 'utf-8');
      expect(source, file).not.toMatch(/startImproveFromVersion|cad-versions-api'|saveDraft|useFixDraft|addChange/);
    }
  });
});
