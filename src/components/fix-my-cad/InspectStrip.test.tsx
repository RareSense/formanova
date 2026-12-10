import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InspectStrip, type InspectStripProps } from './InspectStrip';

vi.mock('@/hooks/useAuthenticatedImage', () => ({ useAuthenticatedImageState: (url: string) => ({ src: url, failed: false }) }));

const base = (over: Partial<InspectStripProps> = {}): InspectStripProps => ({
  photos: ['data:a', 'data:b'],
  pictures: [{ id: 'p1', src: 'data:c', note: '' }],
  openUrl: null,
  words: 'a pear ring with a thin band',
  onOpen: vi.fn(),
  onAddFiles: vi.fn(),
  onSaveWords: vi.fn(),
  ...over,
});

describe('the pictures row and the request under the piece', () => {
  it('shows every picture in one row and opens the tapped one', () => {
    const props = base();
    render(<InspectStrip {...props} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Open your photo 2' }));
    expect(props.onOpen).toHaveBeenCalledWith('data:b');
    fireEvent.click(screen.getByRole('button', { name: 'Open added picture 1' }));
    expect(props.onOpen).toHaveBeenCalledWith('data:c');
  });

  it('marks the picture that is open', () => {
    render(<InspectStrip {...base({ openUrl: 'data:a' })} />);
    expect(screen.getByRole('button', { name: 'Open your photo 1' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('edits the request in place: Save keeps it and says Saved', () => {
    const props = base();
    render(<InspectStrip {...props} />);
    expect(screen.getByText('a pear ring with a thin band')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit your request' }));
    fireEvent.change(screen.getByLabelText('Edit your request'), { target: { value: 'a pear ring, thicker band' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.onSaveWords).toHaveBeenCalledWith('a pear ring, thicker band');
    expect(screen.getByText('Saved!')).toBeTruthy();
  });

  it('Escape or Cancel leaves the request as it was; Enter saves', () => {
    const props = base();
    render(<InspectStrip {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit your request' }));
    fireEvent.change(screen.getByLabelText('Edit your request'), { target: { value: 'other' } });
    fireEvent.keyDown(screen.getByLabelText('Edit your request'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit your request' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onSaveWords).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Edit your request' }));
    fireEvent.change(screen.getByLabelText('Edit your request'), { target: { value: 'new words' } });
    act(() => { fireEvent.keyDown(screen.getByLabelText('Edit your request'), { key: 'Enter' }); });
    expect(props.onSaveWords).toHaveBeenCalledWith('new words');
  });

  it('has no request line when they gave no words', () => {
    render(<InspectStrip {...base({ words: '' })} />);
    expect(screen.queryByRole('button', { name: 'Edit your request' })).toBeNull();
  });

  it('adds pictures from the row', () => {
    const props = base();
    const { container } = render(<InspectStrip {...props} />);
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } });
    expect(props.onAddFiles).toHaveBeenCalledWith([file]);
  });
});
