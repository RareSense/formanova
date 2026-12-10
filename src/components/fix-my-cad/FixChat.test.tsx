import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FixChat, type FixChatProps } from './FixChat';

vi.mock('@/components/sales/RubyOrb', () => ({ RubyOrb: () => <div data-testid="orb" /> }));

const base = (over: Partial<FixChatProps> = {}): FixChatProps => ({
  intro: false,
  label: 'Ruby · AI',
  messages: [
    { id: '1', from: 'ruby', text: 'On this call we will look at your ring together.', at: 1 },
    { id: '2', from: 'user', text: 'the band is thin', at: 2 },
  ],
  tail: null,
  onChoose: vi.fn(),
  onType: vi.fn(),
  onBack: vi.fn(),
  ...over,
});

describe('the chat with Ruby', () => {
  it("shows Ruby's words and the user's as a thread, in order", () => {
    render(<FixChat {...base()} />);
    const ruby = screen.getByText('On this call we will look at your ring together.');
    const user = screen.getByText('the band is thin');
    expect(ruby.compareDocumentPosition(user) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ruby.className).toMatch(/self-start/);
    expect(user.className).toMatch(/self-end/);
  });

  it('shows her Yes / No card after the thread and passes the tap on', () => {
    const props = base({ tail: { say: 'Add this change: "thinner band"?', choices: [{ id: 'yes', label: 'Yes, add it' }, { id: 'no', label: 'No' }] } });
    render(<FixChat {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, add it' }));
    expect(props.onChoose).toHaveBeenCalledWith('yes');
  });

  it('sends typed words from the box at the bottom', () => {
    const props = base();
    render(<FixChat {...props} />);
    fireEvent.change(screen.getByLabelText('Type to the guide'), { target: { value: ' make it gold ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Say it' }));
    expect(props.onType).toHaveBeenCalledWith('make it gold');
  });

  it('uses the sales call buttons on a live call', () => {
    const call = { status: 'live' as const, muted: false, toggleMute: vi.fn(), end: vi.fn(), start: vi.fn() };
    render(<FixChat {...base({ call, intro: true })} />);
    fireEvent.click(screen.getByRole('button', { name: 'End call' }));
    expect(call.end).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Mute' })).toBeTruthy();
    expect(screen.getByTestId('orb')).toBeTruthy();
  });

  // Owner 2026-12-10: while only Ruby's card shows, her words appear as the sales live caption; then in the thread.
  it('shows the sales live caption during the opening, with the Captions button, and the thread after', () => {
    const call = { status: 'live' as const, muted: false, toggleMute: vi.fn(), end: vi.fn(), start: vi.fn() };
    const view = render(<FixChat {...base({ call, intro: true })} />);
    const caption = screen.getByLabelText('Live captions');
    expect(caption.textContent).toBe('the band is thin');
    expect(screen.queryByText('On this call we will look at your ring together.')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Captions' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(screen.queryByLabelText('Live captions')).toBeNull();
    view.rerender(<FixChat {...base({ call, intro: false })} />);
    expect(screen.queryByLabelText('Live captions')).toBeNull();
    expect(screen.getByText('On this call we will look at your ring together.')).toBeTruthy();
  });

  it("captions Ruby's line as it is spoken during the opening", () => {
    const call = { status: 'live' as const, muted: false, toggleMute: vi.fn(), end: vi.fn(), start: vi.fn() };
    render(<FixChat {...base({ call, intro: true, messages: [{ id: '1', from: 'ruby', text: "Hi, I'm Ruby. What would you like to change?", at: 1 }] })} />);
    expect(screen.getByLabelText('Live captions').textContent).toBe("Hi, I'm Ruby. What would you like to change?");
  });
});
