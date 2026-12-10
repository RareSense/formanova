/**
 * The Improve My CAD screen: progressive reveal, nothing added without a yes, and
 * no paid run from "Submit my changes". The 3D canvas is replaced (jsdom has no WebGL).
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { forwardRef, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { startImproveFromVersion } from '@/lib/cad-versions-api';
import { MemoryRouter } from 'react-router-dom';
import { FixScreen, type FixScreenProps } from './FixScreen';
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

const props: FixScreenProps = {
  userId: 'u1',
  assetId: 'a1',
  glbUrl: '/ring.glb',
  versionName: 'V1',
  jewelryType: 'ring',
  facts: { words: 'a pear ring', pieceType: 'Ring', dimensions: '', metal: '', weightAsked: '', weightMade: '' },
  inputs: { status: 'ready', photos: ['data:image/png;base64,orig'] },
  onClose: vi.fn(),
};

/** Renders and lets the stored draft load. */
const open = async (overrides: Partial<FixScreenProps> = {}) => {
  const view = render(<MemoryRouter><FixScreen {...props} {...overrides} /></MemoryRouter>);
  await act(async () => {});
  return view;
};
const press = async (name: string | RegExp) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
};
const type = async (text: string) => {
  fireEvent.change(screen.getByLabelText('Type to the guide'), { target: { value: text } });
  await press('Say it');
};
const stored = () => JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1') ?? '{"changes":[]}');
/** The typed guide opens My request from "Add a picture". */
const openRequest = async () => {
  await press('Add a picture');
};
/** Lets the piece stand still long enough for the screen to hold the view. */
const stop = async () => { await act(async () => { await new Promise((r) => setTimeout(r, STILL_MS + 60)); }); };
/** A finger or mouse turning the piece: down on it, and (optionally) let go. */
const turn = (release = true) => {
  fireEvent(screen.getByTestId('fix-stage'), new MouseEvent('pointerdown', { bubbles: true }));
  if (release) fireEvent(window, new MouseEvent('pointerup'));
};
const enabled = (name: string) => !(screen.getByRole('button', { name }) as HTMLButtonElement).disabled;
const drag = (from: [number, number], to: [number, number]) => {
  const surface = screen.getByTestId('mark-surface');
  const at = (kind: string, [x, y]: [number, number]) =>
    fireEvent(surface, new MouseEvent(kind, { bubbles: true, clientX: x, clientY: y }));
  at('pointerdown', from);
  at('pointermove', to);
  at('pointerup', to);
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,view');
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { left: 0, top: 0, width: 300, height: 150, right: 300, bottom: 150, x: 0, y: 0, toJSON: () => ({}) } as DOMRect,
  );
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('FixScreen', () => {
  it('starts with the piece, the greyed drawing tools and the call bar: no chips or helper text', async () => {
    const { container } = await open();
    expect(screen.queryByRole('button', { name: 'My request' })).toBeNull();
    // Greyed, not hidden, until the piece has stood still.
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toBeTruthy();
    for (const name of ['Circle', 'Arrow', 'Point', 'Text', 'Undo', 'More', 'Close drawing tools']) expect(enabled(name)).toBe(false);
    expect(screen.queryByTestId('mark-surface')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('region', { name: 'Call with Ruby' })).toBeTruthy();
    expect(screen.getByText('No call')).toBeTruthy();
    expect(container.ownerDocument.body.textContent).not.toMatch(/Improve My CAD ·|\p{Extended_Pictographic}/u);
    expect(screen.queryByRole('button', { name: /let me show|show you|mark this view|freeze/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^my changes/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Submit my changes' })).toBeNull();
  });

  it('wakes Circle, Arrow, Point and Text when the piece stops, with Pen, Eraser and colours only on More', async () => {
    await open();
    await stop();
    for (const name of ['Circle', 'Arrow', 'Point', 'Text', 'More']) expect(enabled(name)).toBe(true);
    expect(enabled('Undo')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Eraser' })).toBeNull();
    await press('More');
    for (const name of ['Pen', 'Eraser', 'Thick', 'Red']) expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  it('greys the tools while the piece turns and wakes them when it stops, on a fresh still of the view', async () => {
    await open();
    await stop();
    const shots = vi.mocked(HTMLCanvasElement.prototype.toDataURL).mock.calls.length;
    expect(shots).toBe(1);
    turn(false);
    await act(async () => {});
    expect(enabled('Circle')).toBe(false);
    expect(screen.getByText('Stop to draw')).toBeTruthy();
    // Held down: still turning, however long.
    await stop();
    expect(enabled('Circle')).toBe(false);
    fireEvent(window, new MouseEvent('pointerup'));
    await act(async () => {});
    expect(enabled('Circle')).toBe(false);
    await stop();
    expect(enabled('Circle')).toBe(true);
    expect(screen.queryByText('Stop to draw')).toBeNull();
    expect(vi.mocked(HTMLCanvasElement.prototype.toDataURL).mock.calls.length).toBe(shots + 1);
  });

  it('draws straight on the held view, which fills the stage like the live piece (no bars)', async () => {
    const { container } = await open();
    await stop();
    await press('Circle');
    const picture = screen.getByAltText('The picture you are marking') as HTMLImageElement;
    expect(picture.src).toBe('data:image/jpeg;base64,view');
    expect(picture.dataset.fit).toBe('cover');
    expect(picture.className).toContain('object-cover');
    expect(container.ownerDocument.querySelector('[data-testid="mark-surface"] svg')?.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice');
    // No blurred copy filling bars behind it.
    expect(container.ownerDocument.querySelector('img.blur-2xl')).toBeNull();
  });

  it('does not turn while there are unsaved marks; Close clears them and the piece turns again', async () => {
    await open();
    await stop();
    await press('Circle');
    drag([30, 30], [200, 120]);
    await act(async () => {});
    // The marks cover the piece: a press lands on them, not on the 3D view.
    expect(screen.getByTestId('mark-surface')).toBeTruthy();
    expect(enabled('Undo')).toBe(true);
    expect(enabled('Circle')).toBe(true);
    await press('Close drawing tools');
    expect(screen.queryByTestId('mark-surface')).toBeNull();
    turn();
    await act(async () => {});
    expect(enabled('Circle')).toBe(false);
    await stop();
    expect(enabled('Circle')).toBe(true);
  });

  it('adds a marked change only after yes, then opens My changes with Send when they are done', async () => {
    await open();
    await stop();
    await press('Circle');
    drag([30, 30], [200, 120]);
    await type('band is too thin');
    expect(screen.queryByRole('button', { name: 'Submit my changes' })).toBeNull();
    await press('Yes, add it');
    const draft = stored();
    expect(draft.changes[0]).toMatchObject({ text: 'band is too thin', source: 'view', picture: 'data:image/jpeg;base64,marked' });
    expect(draft.changes[0].marks).toHaveLength(1);
    await press('No, that is all');
    const sheet = screen.getByRole('dialog', { name: 'My changes' });
    expect(within(sheet).getByText('1. band is too thin')).toBeTruthy();
    expect(within(sheet).getByText('Saving...')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Submit my changes' })).toBeTruthy();
  });

  it('keeps the changes when reopened and lets the user remove one', async () => {
    const first = await open();
    await type('wider band');
    await press('Yes, add it');
    first.unmount();
    await open();
    await press('My changes');
    await press('Remove change 1');
    expect(stored().changes).toHaveLength(0);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not send or charge: Submit says it is not open yet', async () => {
    await open();
    await type('wider band');
    await press('Yes, add it');
    await press('No, that is all');
    await press('Submit my changes');
    // Owner 2026-12-11: the submit step is a card in the chat, never a panel.
    expect(screen.queryByRole('dialog')).toBeNull();
    const card = screen.getByTestId('submit-card');
    expect(card.textContent).toMatch(/not open yet/i);
    expect(card.textContent).toMatch(/nothing was charged/i);
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    // Reading and saving the unsent draft is all the screen may ask the server.
    for (const [url, init] of vi.mocked(authenticatedFetch).mock.calls) {
      expect([url, init?.method ?? 'GET']).toEqual(['/api/assets/a1', expect.stringMatching(/^(GET|PATCH)$/)]);
    }
  });

  it('shows real values and Not given in My request, which only reads them; lines change beside the piece', async () => {
    await open();
    await openRequest();
    const sheet = screen.getByRole('dialog', { name: 'My request' });
    expect(within(sheet).getByText('a pear ring')).toBeTruthy();
    expect(within(sheet).getAllByText('Not given').length).toBeGreaterThan(0);
    expect(within(sheet).queryByRole('textbox')).toBeNull();
  });

  it('adds a pasted picture beside the originals, with a note and Remove', async () => {
    await open();
    const file = new File(['x'], 'ref.png', { type: 'image/png' });
    await act(async () => {
      const paste = new Event('paste', { bubbles: true });
      Object.assign(paste, { clipboardData: { files: [file] } });
      document.dispatchEvent(paste);
    });
    expect(screen.getByAltText('Your photo 1')).toBeTruthy();
    expect(screen.getByAltText('Added picture 1')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Note for added picture 1'), { target: { value: 'like this clasp' } });
    await press('Remove added picture 1');
    expect(screen.queryByAltText('Added picture 1')).toBeNull();
  });

  it('lets a photo be marked, and can go back to the 3D piece', async () => {
    await open();
    await openRequest();
    await press('Mark your photo 1');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(enabled('Circle')).toBe(true);
    expect((screen.getByAltText('The picture you are marking') as HTMLImageElement).dataset.fit).toBe('contain');
    await press('Close drawing tools');
    expect(screen.queryByTestId('mark-surface')).toBeNull();
  });

  it('still draws and adds on a plain http address, where randomUUID does not exist', async () => {
    vi.stubGlobal('crypto', {});
    await open();
    await stop();
    await press('Arrow');
    drag([30, 30], [200, 120]);
    await type('thicker');
    await press('Yes, add it');
    expect(stored().changes).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('says the originals could not be loaded rather than showing none', async () => {
    await open({ inputs: { status: 'failed', photos: [] } });
    await openRequest();
    expect(screen.getByText(/could not load your original words and photos/i)).toBeTruthy();
  });

  it('closes from the one Back control', async () => {
    const onClose = vi.fn();
    await open({ onClose });
    await press('Close Revise My CAD');
    expect(onClose).toHaveBeenCalledOnce();
  });

  // Owner 2026-12-10: the inspect side shows every picture in a row and their request, editable in place.
  it('opens a picture from the row big in place of the piece', async () => {
    await open();
    await press('Open your photo 1');
    expect((screen.getByAltText('The picture you are marking') as HTMLImageElement).dataset.fit).toBe('contain');
  });

  it('saves an edit to their words beside the piece, listed once as a change', async () => {
    await open();
    expect(screen.getByText('a pear ring')).toBeTruthy();
    await press('Change words: a pear ring');
    fireEvent.change(screen.getByLabelText('New words'), { target: { value: 'a pear ring, thicker band' } });
    await press('Save');
    expect(stored().edits.words).toBe('a pear ring, thicker band');
    expect(stored().changes.map((c: { text: string }) => c.text)).toEqual(['Words: "a pear ring" -> "a pear ring, thicker band"']);
    expect(screen.getByRole('button', { name: 'Change words: a pear ring, thicker band, was a pear ring' })).toBeTruthy();
  });

  it('keeps what the user typed to the guide in the chat', async () => {
    await open();
    await type('the band is too thin');
    expect(screen.getByText('the band is too thin')).toBeTruthy();
  });
});
