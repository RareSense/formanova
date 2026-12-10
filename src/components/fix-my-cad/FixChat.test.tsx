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
    let on = true;
    const captions = { on, toggle: () => { on = !on; } };
    const view = render(<FixChat {...base({ call, intro: true, captions })} />);
    const caption = screen.getByLabelText('Live captions');
    expect(caption.textContent).toBe('the band is thin');
    expect(screen.queryByText('On this call we will look at your ring together.')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Captions' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    view.rerender(<FixChat {...base({ call, intro: true, captions: { on, toggle: captions.toggle } })} />);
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

  // Owner 2026-12-10: the card alone is the sales card: language picker, caption, call buttons, a Chat button. No explainer text.
  it('shows the language picker and a Chat button that opens the thread and the type box', () => {
    const call = { status: 'live' as const, muted: false, toggleMute: vi.fn(), end: vi.fn(), start: vi.fn() };
    const onChange = vi.fn();
    render(<FixChat {...base({ call, intro: true, language: { languages: [{ code: 'en', name: 'English' }, { code: 'fr', name: 'French' }], value: 'en', onChange } })} />);
    expect(screen.getByRole('combobox', { name: 'Language' }).textContent).toContain('English');
    expect(screen.queryByLabelText('Type to the guide')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
    expect(screen.getByLabelText('Type to the guide')).toBeTruthy();
    expect(screen.getByText('On this call we will look at your ring together.')).toBeTruthy();
  });

  // Owner 2026-12-10: no lone chat bubble under "Connecting..."; once live, Chat sits in the call row beside Mute / Captions / End.
  it('shows no Chat button while connecting, and puts it in the call row once live, same size as Mute', () => {
    const connecting = { status: 'connecting' as const, muted: false, toggleMute: vi.fn(), end: vi.fn(), start: vi.fn() };
    const view = render(<FixChat {...base({ call: connecting, intro: true })} />);
    expect(screen.queryByRole('button', { name: 'Chat' })).toBeNull();
    view.unmount();
    const live = { ...connecting, status: 'live' as const };
    render(<FixChat {...base({ call: live, intro: true, captions: { on: true, toggle: vi.fn() } })} />);
    const chat = screen.getByRole('button', { name: 'Chat' });
    const mute = screen.getByRole('button', { name: 'Mute' });
    expect(chat.parentElement).toBe(mute.parentElement);
    const row = Array.from(mute.parentElement!.children).map((b) => b.getAttribute('aria-label'));
    expect(row).toEqual(['Mute', 'Captions', 'Chat', 'End call']);
    const size = (el: Element) => el.className.split(' ').filter((c) => /^(h|w)-/.test(c)).sort().join(' ');
    expect(size(chat)).toBe(size(mute));
  });

  it('still opens typing when the mic is refused: thread and type box, no Chat button needed', () => {
    const call = { status: 'failed' as const, muted: false, toggleMute: vi.fn(), end: vi.fn(), start: vi.fn() };
    render(<FixChat {...base({ call, intro: true })} />);
    expect(screen.getByLabelText('Type to the guide')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Call Ruby' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chat' })).toBeNull();
  });

  it('uses the given End handler and shows a Yes button to open the 3D view only when offered', () => {
    const call = { status: 'live' as const, muted: false, toggleMute: vi.fn(), end: vi.fn(), start: vi.fn() };
    const onEnd = vi.fn();
    const view = render(<FixChat {...base({ call, intro: true, onEnd })} />);
    expect(screen.queryByRole('button', { name: 'Yes, open 3D' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'End call' }));
    expect(onEnd).toHaveBeenCalled();
    expect(call.end).not.toHaveBeenCalled();
    const onOpenView = vi.fn();
    view.rerender(<FixChat {...base({ call, intro: true, onEnd, onOpenView })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, open 3D' }));
    expect(onOpenView).toHaveBeenCalled();
  });

  // Owner 2026-12-10: each marked picture is their own bubble in the chat, with a comment box, Delete (+Undo) and tap to enlarge.
  it('shows a marked picture as their bubble with a comment box, delete with Undo, and a big view', () => {
    const onComment = vi.fn();
    const onDelete = vi.fn();
    const onBig = vi.fn();
    const onUndoDelete = vi.fn();
    const annotations = [{ id: 'c1', n: 1, picture: 'data:image/jpeg;base64,m', text: 'thinner band', note: '', at: 1.5 }];
    const view = render(<FixChat {...base({ annotations, onComment, onDelete, onBig })} />);
    const bubble = screen.getByTestId('annotation');
    const ruby = screen.getByText('On this call we will look at your ring together.');
    expect(ruby.compareDocumentPosition(bubble) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bubble.compareDocumentPosition(screen.getByText('the band is thin')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Comment on marked picture 1'), { target: { value: 'left side only' } });
    expect(onComment).toHaveBeenCalledWith('c1', 'left side only');
    fireEvent.click(screen.getByRole('button', { name: 'See marked picture 1 big' }));
    expect(onBig).toHaveBeenCalledWith('c1');
    fireEvent.click(screen.getByRole('button', { name: 'Delete marked picture 1' }));
    expect(onDelete).toHaveBeenCalledWith('c1');
    view.rerender(<FixChat {...base({ annotations, onBig, big: 'c1', deleted: { n: 2 }, onUndoDelete })} />);
    expect(screen.getByRole('dialog', { name: 'Marked picture 1' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onBig).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole('button', { name: 'Undo delete' }));
    expect(onUndoDelete).toHaveBeenCalled();
  });
});
