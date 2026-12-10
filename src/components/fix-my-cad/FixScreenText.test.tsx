/**
 * Typing to Ruby without a microphone: a real answered chat with the same
 * show-only tools and claim check, saved as a cad_fix call. The scripted guide
 * is only the last fallback, and says what it is.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { forwardRef, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startImproveFromVersion } from '@/lib/cad-versions-api';
import type { FixTextAnswer, FixTextRequest } from '@/lib/fix-my-cad/fix-text-api';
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
vi.mock('@/lib/fix-my-cad/pictures', () => ({ composePicture: vi.fn(async () => null), fileToPicture: vi.fn(async () => null) }));
const saved = vi.hoisted(() => vi.fn(async (_owner: string, _record: Record<string, unknown>) => true));
vi.mock('@/lib/fix-my-cad/call-record', async (original) => ({
  ...(await original<typeof import('@/lib/fix-my-cad/call-record')>()),
  saveFixCall: saved, saveFixCallOnPageHide: vi.fn(), retryFixCalls: vi.fn(async () => 0),
}));

const answer = (reply: string, extra: Partial<FixTextAnswer> = {}): FixTextAnswer =>
  ({ response_id: 'r1', reply, tool_calls: [], flags: [], ...extra });
const text = vi.fn<(request: FixTextRequest) => Promise<FixTextAnswer>>();
const micDenied = (callbacks: CallCallbacks) => ({
  start: async (_options: StartOptions) => { callbacks.onError?.('mic_denied'); callbacks.onEnded?.({ turns: [], reason: 'error' }); },
  appendInstruction: () => false, sendUserText: () => false, toggleMute: () => {}, end: async () => {},
}) as unknown as WebRTCCall;

const props: FixScreenProps = {
  userId: 'u1', assetId: 'a1', glbUrl: '/ring.glb', versionName: 'V1', jewelryType: 'ring',
  facts: { words: 'a pear ring', pieceType: 'Ring', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  inputs: { status: 'ready', photos: [] },
  onClose: vi.fn(),
  voice: { ready: true, version: { improvable: true }, priceCredits: 140, creditsAvailable: 300, createCall: micDenied, sendText: text },
};

const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 90)); }); };
const open = async () => {
  const view = render(<MemoryRouter><FixScreen {...props} /></MemoryRouter>);
  await settle();
  await settle();
  return view;
};
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const type = async (words: string) => {
  fireEvent.change(screen.getByLabelText('Type to the guide'), { target: { value: words } });
  await press('Say it');
  await settle();
  await settle();
};
/** How many changes are in the saved draft. */
const changes = () => JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1') ?? '{"changes":[]}').changes.length;

beforeEach(() => {
  localStorage.clear();
  // The previous test's screen unmounts after afterEach, which saves its chat.
  saved.mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,view');
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); text.mockReset(); });

describe('typing to Ruby with no microphone', () => {
  it('is answered by Ruby, with this piece\'s facts', async () => {
    text.mockResolvedValue(answer('Show me where on the band.'));
    await open();
    expect(screen.getByText('Microphone not allowed. Type to Ruby.')).toBeTruthy();
    await type('the band is too thick');
    expect(screen.getByText('Show me where on the band.')).toBeTruthy();
    expect(text.mock.calls[0][0]).toMatchObject({ text: 'the band is too thick', previous_id: null });
    expect(text.mock.calls[0][0].fix_context.piece_type.value).toBe('ring');
  });

  it('runs her show-only tools and returns the real screen; a typed yes adds nothing', async () => {
    text.mockResolvedValueOnce(answer('', { tool_calls: [{ call_id: 'c1', name: 'propose_change', arguments: '{"text":"thinner band"}' }] }))
      .mockResolvedValueOnce(answer('Tap Yes or No.', { response_id: 'r2' }))
      .mockResolvedValue(answer('Please tap the button.', { response_id: 'r3' }));
    await open();
    await type('thinner band please');
    expect(JSON.parse(text.mock.calls[1][0].tool_outputs![0].output)).toMatchObject({ added: false, awaiting_tap: true, changes_count: 0 });
    expect(text.mock.calls[1][0].previous_id).toBe('r1');
    await type('yes');
    expect(changes()).toBe(0);
    await press('Yes, add it');
    await settle();
    expect(changes()).toBe(1);
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    await type('done');
    expect(text.mock.calls.at(-1)![0].screen_notes).toContain('The user tapped Yes. Change 1 was added.');
  });

  it('never shows a number nobody gave', async () => {
    text.mockResolvedValue(answer('It weighs 6 grams.'));
    await open();
    await type('how heavy is it');
    expect(screen.queryByText('It weighs 6 grams.')).toBeNull();
    expect(screen.getByText('Weight: not available for this piece')).toBeTruthy();
  });

  it('falls back to a scripted guide that says it is scripted, keeping the words', async () => {
    text.mockRejectedValue(new Error('down'));
    await open();
    await type('the stone sits crooked');
    expect(screen.getByText('Scripted guide, not Ruby.')).toBeTruthy();
    expect(screen.getByText('Add this change: "the stone sits crooked"?')).toBeTruthy();
  });

  it('saves the chat as a cad_fix call when the screen closes', async () => {
    text.mockResolvedValue(answer('Show me.'));
    const view = await open();
    await type('thinner');
    view.unmount();
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saved.mock.calls[0][1]).toMatchObject({
      purpose: 'cad_fix', cad_asset_id: 'a1', mode: 'text',
      turns: [{ role: 'client', text: 'thinner' }, { role: 'ruby', text: 'Show me.' }],
    });
  });
});
