import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { InputsColumn, type InputsColumnProps } from './InputsColumn';

vi.mock('@/hooks/useAuthenticatedImage', () => ({ useAuthenticatedImageState: (url: string) => ({ src: url, failed: false }) }));
// Radix Select renders 21 options; give it room under full-suite load.
vi.setConfig({ testTimeout: 20_000 });

beforeAll(() => {
  // Radix Select needs these in jsdom.
  const proto = window.HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.hasPointerCapture ??= () => false;
  proto.releasePointerCapture ??= () => undefined;
  proto.scrollIntoView ??= () => undefined;
});

const FACTS: RequestFacts = {
  words: 'a pear ring with a thin band', pieceType: 'Ring', dimensions: '', metal: '14K Yellow Gold', weightAsked: '6 g (+/- 10%)', weightMade: '',
};

const base = (over: Partial<InputsColumnProps> = {}): InputsColumnProps => ({
  photos: ['data:a', 'data:b'],
  pictures: [{ id: 'p1', src: 'data:c', note: '' }],
  openUrl: null,
  facts: FACTS,
  edits: {},
  onOpen: vi.fn(),
  onAddFiles: vi.fn(),
  onSave: vi.fn(),
  onPreviewMetal: vi.fn(),
  ...over,
});

describe('their original inputs beside the piece', () => {
  it('shows every picture as its own tile, then the upload tile, and opens the tapped one', () => {
    const props = base();
    render(<InputsColumn {...props} />);
    const tiles = within(screen.getByRole('list', { name: 'Your pictures' })).getAllByRole('listitem');
    expect(tiles).toHaveLength(3);
    for (const tile of tiles) expect(tile.querySelectorAll('img')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Open your photo 2' }));
    expect(props.onOpen).toHaveBeenCalledWith('data:b');
    fireEvent.click(screen.getByRole('button', { name: 'Open added picture 1' }));
    expect(props.onOpen).toHaveBeenCalledWith('data:c');
    expect(screen.getByRole('button', { name: 'Upload a picture' })).toBeTruthy();
  });

  it('marks the picture that is open', () => {
    render(<InputsColumn {...base({ openUrl: 'data:a' })} />);
    expect(screen.getByRole('button', { name: 'Open your photo 1' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('lists piece, metal, dimensions, weight asked and their words, with short labels', () => {
    render(<InputsColumn {...base()} />);
    const lines = screen.getByRole('list', { name: 'Your request' });
    expect(within(lines).getByText('Ring')).toBeTruthy();
    expect(within(lines).getByText('14K Yellow Gold')).toBeTruthy();
    expect(within(lines).getByText('6 g (+/- 10%)')).toBeTruthy();
    expect(within(lines).getByText('a pear ring with a thin band')).toBeTruthy();
    expect(within(lines).queryByText(/unknown|not given/i)).toBeNull();
    for (const label of ['Piece', 'Metal', 'Dimensions', 'Weight', 'Words']) expect(within(lines).getByText(label)).toBeTruthy();
  });

  it('shows Dimensions read from their words, and a one-word Add when there are none', () => {
    const { unmount } = render(<InputsColumn {...base({ facts: { ...FACTS, dimensions: 'US 7, 2mm wide' } })} />);
    expect(screen.getByRole('button', { name: 'Change dimensions: US 7, 2mm wide' })).toBeTruthy();
    unmount();
    const props = base();
    render(<InputsColumn {...props} />);
    const add = screen.getByRole('button', { name: 'Change dimensions: add' });
    expect(within(add).getByText('Add')).toBeTruthy();
    fireEvent.click(add);
    fireEvent.change(screen.getByLabelText('New dimensions'), { target: { value: ' EU 50, band 3 mm ' } });
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(props.onSave).toHaveBeenCalledWith('dimensions', 'EU 50, band 3 mm');
  });

  it('changes the piece type from the site list only', async () => {
    const props = base();
    render(<InputsColumn {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change piece: Ring' }));
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'New piece' }), { key: 'Enter' });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Ring', 'Necklace', 'Bracelet', 'Earring', 'Other']);
    fireEvent.click(await screen.findByRole('option', { name: 'Necklace' }));
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(props.onSave).toHaveBeenCalledWith('pieceType', 'Necklace');
  });

  it('edits a line in place; Save hands up the checked value, Cancel and Escape keep it as it was', () => {
    const props = base();
    render(<InputsColumn {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change weight: 6 g (+/- 10%)' }));
    const input = screen.getByLabelText('New weight in grams');
    expect((input as HTMLInputElement).value).toBe('6');
    fireEvent.change(input, { target: { value: 'heavy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Grams/);
    expect(props.onSave).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '8' } });
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(props.onSave).toHaveBeenCalledWith('weightAsked', '8 g (+/- 10%)');
    expect(screen.getByText('Saved!')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Change words: a pear ring with a thin band' }));
    fireEvent.change(screen.getByLabelText('New words'), { target: { value: 'other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change words: a pear ring with a thin band' }));
    fireEvent.keyDown(screen.getByLabelText('New words'), { key: 'Escape' });
    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('request-line-editor')).toBeNull();
  });

  it('picks a metal from the site list, previews it, and stops the preview on Cancel', async () => {
    const props = base();
    render(<InputsColumn {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change metal: 14K Yellow Gold' }));
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'New metal' }), { key: 'Enter' });
    expect(screen.getAllByRole('option').length).toBe(21);
    expect(screen.queryByRole('option', { name: /nickel/ })).toBeNull();
    expect(screen.getByRole('option', { name: '18K White Gold' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('option', { name: '18K Rose Gold' }));
    expect(props.onPreviewMetal).toHaveBeenLastCalledWith('18K Rose Gold');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onPreviewMetal).toHaveBeenLastCalledWith(null);
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('shows was -> now on an edited line', () => {
    render(<InputsColumn {...base({ edits: { metal: '18K White Gold (nickel)' } })} />);
    // "(nickel)" is left off on screen; the stored value stays exact.
    const line = screen.getByRole('button', { name: 'Change metal: 18K White Gold, was 14K Yellow Gold' });
    expect(within(line).getByText('14K Yellow Gold').tagName).toBe('S');
    expect(within(line).getByText('18K White Gold')).toBeTruthy();
    expect(within(line).queryByText(/nickel/)).toBeNull();
  });

  it('adds pictures from the upload tile', () => {
    const props = base();
    const { container } = render(<InputsColumn {...props} />);
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } });
    expect(props.onAddFiles).toHaveBeenCalledWith([file]);
  });
});

// Owner 2026-12-10: an X on their photo only marks it removed (nothing deleted), shown faded with Undo.
describe('removing one of their photos', () => {
  it('marks it removed with Undo and never deletes it', () => {
    const props = base({ onRemove: vi.fn(), onUndoRemove: vi.fn() });
    const view = render(<InputsColumn {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo 2' }));
    expect(props.onRemove).toHaveBeenCalledWith(1);
    view.rerender(<InputsColumn {...props} removed={[1]} />);
    expect(screen.getByRole('button', { name: 'Open your photo 2' })).toBeTruthy();
    expect(screen.getByText('Removed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove photo 2' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo remove photo 2' }));
    expect(props.onUndoRemove).toHaveBeenCalledWith(1);
  });

  it('has no remove on pictures they added here (those have their own remove)', () => {
    render(<InputsColumn {...base({ onRemove: vi.fn() })} />);
    expect(screen.getAllByRole('button', { name: /^Remove photo/ })).toHaveLength(2);
  });
});
