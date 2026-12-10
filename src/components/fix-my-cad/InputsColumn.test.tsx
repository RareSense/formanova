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
  words: 'a pear ring with a thin band', pieceType: 'Ring', size: '', metal: '14K Yellow Gold', weightAsked: '6 g (+/- 10%)', weightMade: '',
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

  it('lists piece, metal, weight asked and their words; no size line when none was given', () => {
    render(<InputsColumn {...base()} />);
    const lines = screen.getByRole('list', { name: 'Your request' });
    expect(within(lines).getByText('Ring')).toBeTruthy();
    expect(within(lines).getByText('14K Yellow Gold')).toBeTruthy();
    expect(within(lines).getByText('6 g (+/- 10%)')).toBeTruthy();
    expect(within(lines).getByText('a pear ring with a thin band')).toBeTruthy();
    expect(within(lines).queryByText(/size/i)).toBeNull();
    expect(within(lines).queryByText(/unknown|not given/i)).toBeNull();
    // The piece type is shown, not edited (Send carries no piece type).
    expect(screen.queryByRole('button', { name: /change piece/i })).toBeNull();
  });

  it('shows a size when one was given', () => {
    render(<InputsColumn {...base({ facts: { ...FACTS, size: 'US 7' } })} />);
    expect(screen.getByRole('button', { name: 'Change size: US 7' })).toBeTruthy();
  });

  it('edits a line in place; Save hands up the checked value, Cancel and Escape keep it as it was', () => {
    const props = base();
    render(<InputsColumn {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change weight asked: 6 g (+/- 10%)' }));
    const input = screen.getByLabelText('New weight asked in grams');
    expect((input as HTMLInputElement).value).toBe('6');
    fireEvent.change(input, { target: { value: 'heavy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toMatch(/grams/);
    expect(props.onSave).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '8' } });
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(props.onSave).toHaveBeenCalledWith('weightAsked', '8 g (+/- 10%)');
    expect(screen.getByText('Saved!')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Change your words: a pear ring with a thin band' }));
    fireEvent.change(screen.getByLabelText('New words'), { target: { value: 'other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change your words: a pear ring with a thin band' }));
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
    fireEvent.click(await screen.findByRole('option', { name: '18K Rose Gold' }));
    expect(props.onPreviewMetal).toHaveBeenLastCalledWith('18K Rose Gold');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onPreviewMetal).toHaveBeenLastCalledWith(null);
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('shows was -> now on an edited line', () => {
    render(<InputsColumn {...base({ edits: { metal: '18K White Gold (nickel)' } })} />);
    const line = screen.getByRole('button', { name: 'Change metal: 18K White Gold (nickel), was 14K Yellow Gold' });
    expect(within(line).getByText('14K Yellow Gold').tagName).toBe('S');
    expect(within(line).getByText('18K White Gold (nickel)')).toBeTruthy();
  });

  it('adds pictures from the upload tile', () => {
    const props = base();
    const { container } = render(<InputsColumn {...props} />);
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } });
    expect(props.onAddFiles).toHaveBeenCalledWith([file]);
  });
});
