/**
 * The Improve My CAD screen: progressive reveal, nothing added without a yes, and
 * no paid run from "Send my changes". The 3D canvas is replaced (jsdom has no WebGL).
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { forwardRef, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticatedFetch } from '@/lib/authenticated-fetch';
import { startImproveFromVersion } from '@/lib/cad-versions-api';
import { FixScreen, type FixScreenProps } from './FixScreen';

vi.mock('@/components/text-to-cad/CADCanvas', () => ({
  default: forwardRef(function Canvas({ onModelReady }: { onModelReady?: () => void }, _ref) {
    useEffect(() => { onModelReady?.(); }, [onModelReady]);
    return <canvas />;
  }),
}));
vi.mock('@/lib/gpu-detect', () => ({ getRefractionSupport: () => ({ safe: false }), recordRefractionCrash: vi.fn() }));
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
  facts: { words: 'a pear ring', pieceType: 'Ring', size: '', metal: '', weightAsked: '', weightMade: '' },
  inputs: { status: 'ready', photos: ['data:image/png;base64,orig'] },
  onClose: vi.fn(),
};

/** Renders and lets the stored draft load. */
const open = async (overrides: Partial<FixScreenProps> = {}) => {
  const view = render(<FixScreen {...props} {...overrides} />);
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
  it('starts with only the piece, My request and the guide', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'My request' })).toBeTruthy();
    expect(screen.getByText('Typed guide. Voice calls are not available yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Circle' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^my changes/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send my changes' })).toBeNull();
  });

  it('reveals Circle, Arrow, Point and Undo only after yes, and extras only on More', async () => {
    await open();
    await press('Yes, let me show you');
    for (const name of ['Circle', 'Arrow', 'Point', 'Undo']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Eraser' })).toBeNull();
    await press('More');
    for (const name of ['Pen', 'Text', 'Eraser', 'Thick', 'Red']) expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  it('adds a marked change only after yes, then offers My changes and Send', async () => {
    await open();
    await press('Yes, let me show you');
    drag([30, 30], [200, 120]);
    await type('band is too thin');
    expect(screen.queryByRole('button', { name: 'Send my changes' })).toBeNull();
    await press('Yes, add it');
    expect(screen.getByRole('button', { name: 'My changes (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send my changes' })).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1')!);
    expect(stored.changes[0]).toMatchObject({ text: 'band is too thin', source: 'view', picture: 'data:image/jpeg;base64,marked' });
    expect(stored.changes[0].marks).toHaveLength(1);
    expect(screen.getByText('Saving...')).toBeTruthy();
  });

  it('keeps the changes when reopened and lets the user remove one', async () => {
    const first = await open();
    await type('wider band');
    await press('Yes, add it');
    first.unmount();
    await open();
    await press('My changes (1)');
    await press('Remove change 1');
    expect(screen.queryByRole('button', { name: /^my changes/i })).toBeNull();
  });

  it('does not send or charge: Send says it is not available yet', async () => {
    await open();
    await type('wider band');
    await press('Yes, add it');
    await press('Send my changes');
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/not available yet/i)).toBeTruthy();
    expect(within(dialog).getByText(/nothing was sent and nothing was charged/i)).toBeTruthy();
    expect(startImproveFromVersion).not.toHaveBeenCalled();
    // Reading and saving the unsent draft is all the screen may ask the server.
    for (const [url, init] of vi.mocked(authenticatedFetch).mock.calls) {
      expect([url, init?.method ?? 'GET']).toEqual(['/api/assets/a1', expect.stringMatching(/^(GET|PATCH)$/)]);
    }
  });

  it('shows real values, Not given for the rest, and keeps the original beside an edit', async () => {
    await open();
    await press('My request');
    expect((screen.getByLabelText('Your words') as HTMLTextAreaElement).value).toBe('a pear ring');
    expect((screen.getByLabelText('Size') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Size') as HTMLInputElement).placeholder).toBe('Not given');
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: 'US 7' } });
    fireEvent.change(screen.getByLabelText('Your words'), { target: { value: 'a pear ring, wider' } });
    expect(screen.getByText('You first wrote: a pear ring')).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem('formanova_fix_draft:u1:a1')!);
    expect(stored.edits).toEqual({ size: 'US 7', words: 'a pear ring, wider' });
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
    await press('My request');
    await press('Mark your photo 1');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Circle' })).toBeTruthy();
    await press('Back to the 3D piece');
    expect(screen.queryByTestId('mark-surface')).toBeNull();
  });

  it('still draws and adds on a plain http address, where randomUUID does not exist', async () => {
    vi.stubGlobal('crypto', {});
    await open();
    await press('Yes, let me show you');
    drag([30, 30], [200, 120]);
    await type('thicker');
    await press('Yes, add it');
    expect(screen.getByRole('button', { name: 'My changes (1)' })).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it('says the originals could not be loaded rather than showing none', async () => {
    await open({ inputs: { status: 'failed', photos: [] } });
    await press('My request');
    expect(screen.getByText(/could not load your original words and photos/i)).toBeTruthy();
  });

  it('can hide and enlarge the guide', async () => {
    await open();
    await press('Hide guide');
    expect(screen.queryByLabelText('Type to the guide')).toBeNull();
    await press('Show guide');
    await press('Bigger guide');
    expect(screen.getByRole('button', { name: 'Smaller guide' })).toBeTruthy();
  });
});
