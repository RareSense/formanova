/**
 * Revise My CAD with No call (owner 2026-12-10): like commenting on a PDF. A pin or a
 * circle gets a note box right there; mark + note = one change. No chat, no AI.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { forwardRef, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NoCallScreen, type NoCallScreenProps } from './NoCallScreen';
import { STILL_MS } from './FixStage';

vi.mock('@/components/text-to-cad/CADCanvas', () => ({
  default: forwardRef(function Canvas({ onModelReady }: { onModelReady?: () => void }, _ref) {
    useEffect(() => { onModelReady?.(); }, [onModelReady]);
    return <canvas />;
  }),
}));
vi.mock('@/lib/gpu-detect', () => ({ getRefractionSupport: () => ({ safe: false }), recordRefractionCrash: vi.fn() }));
// Each test mounts the whole screen (viewer, chat, inputs): ~1 s alone, past 5 s on a busy full run. Same budget as InputsColumn.test.
vi.setConfig({ testTimeout: 15_000 });
vi.mock('@/lib/authenticated-fetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/cad-versions-api', () => ({ startImproveFromVersion: vi.fn() }));
vi.mock('@/lib/fix-my-cad/pictures', () => ({
  composePicture: vi.fn(async () => 'data:image/jpeg;base64,marked'),
  fileToPicture: vi.fn(async (file: File) => (file.type.startsWith('image/') ? 'data:image/jpeg;base64,added' : null)),
}));

const props: NoCallScreenProps = {
  userId: 'u1', assetId: 'a1', glbUrl: '/ring.glb', jewelryType: 'ring', originalWords: 'a pear ring', onClose: vi.fn(),
};
const open = async (overrides: Partial<NoCallScreenProps> = {}) => {
  const view = render(<NoCallScreen {...props} {...overrides} />);
  await act(async () => {});
  return view;
};
const press = async (name: string | RegExp) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
};
const stored = () => JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1') ?? '{"changes":[]}');
const stop = async () => { await act(async () => { await new Promise((r) => setTimeout(r, STILL_MS + 60)); }); };
const tap = (x: number, y: number) => {
  const surface = screen.getByTestId('mark-surface');
  fireEvent(surface, new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
  fireEvent(surface, new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }));
};
const pin = async (x: number, y: number, text: string) => {
  tap(x, y);
  await act(async () => {});
  fireEvent.change(screen.getByRole('textbox', { name: 'Note for this spot' }), { target: { value: text } });
  await press('Add');
  await act(async () => {});
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,view');
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { left: 0, top: 0, width: 300, height: 150, right: 300, bottom: 150, x: 0, y: 0, toJSON: () => ({}) } as DOMRect,
  );
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('NoCallScreen', () => {
  it('has the piece, the tools, Anything else? and Submit; no chat, no call, no AI', async () => {
    await open();
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Anything else?' })).toBeTruthy();
    expect((screen.getByRole('button', { name: /^Submit/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('fix-chat')).toBeNull();
    expect(screen.queryByRole('button', { name: /end call|mute/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/ruby|team/i);
  });

  it('a tap with Point (the default) opens a note box there; pin + note is one change with its picture', async () => {
    await open();
    await stop();
    await press('Point');
    await pin(40, 40, 'make this prong thinner');
    await pin(120, 60, 'bigger stone');
    const changes = stored().changes;
    expect(changes.map((c: { text: string }) => c.text)).toEqual(['make this prong thinner', 'bigger stone']);
    expect(changes[0].marks).toHaveLength(1);
    expect(changes[0].marks[0].tool).toBe('point');
    expect(changes[0].picture).toBe('data:image/jpeg;base64,marked');
    expect(screen.getByRole('list', { name: 'My notes' }).textContent).toContain('bigger stone');
    expect(screen.getByRole('button', { name: 'Submit (2)' })).toBeTruthy();
  });

  it('Cancel on a note box removes its pin and adds nothing', async () => {
    await open();
    await stop();
    await press('Point');
    tap(40, 40);
    await act(async () => {});
    await press('Cancel');
    expect(screen.queryByRole('textbox', { name: 'Note for this spot' })).toBeNull();
    expect(stored().changes).toHaveLength(0);
  });

  it('Anything else? adds a words-only change; notes can be edited and deleted', async () => {
    await open();
    fireEvent.change(screen.getByRole('textbox', { name: 'Anything else?' }), { target: { value: 'make it 18K' } });
    await press('Add to my notes');
    expect(stored().changes[0]).toMatchObject({ text: 'make it 18K', marks: [], picture: null, source: 'words' });
    await press('Edit note 1');
    fireEvent.change(screen.getByRole('textbox', { name: 'Edit note 1' }), { target: { value: 'make it 18K white' } });
    await press('Save');
    expect(stored().changes[0].text).toBe('make it 18K white');
    await press('Delete note 1');
    expect(stored().changes).toHaveLength(0);
  });

  it('Submit opens the same submit step; Back closes the screen', async () => {
    const onClose = vi.fn();
    await open({ onClose });
    fireEvent.change(screen.getByRole('textbox', { name: 'Anything else?' }), { target: { value: 'thinner band' } });
    await press('Add to my notes');
    await press('Submit (1)');
    expect(screen.getByText('Submitting is not open yet.')).toBeTruthy();
    await press('OK');
    await press('Close Revise My CAD');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
