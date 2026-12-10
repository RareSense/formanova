/**
 * Phone (owner 2026-12-10): the tools sit at the top, over the piece, and are hidden while it turns; only the short
 * hint shows then. Over the piece, so showing or hiding them never resizes it (a resize counts as moving).
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MarkTools, type MarkToolsProps } from './MarkTools';

const props = (enabled: boolean, phone = true): MarkToolsProps => ({
  phone, enabled, hint: 'Stop to draw', drawing: false, tool: 'circle', onTool: vi.fn(), colour: '#22c55e',
  onColour: vi.fn(), thick: false, onThick: vi.fn(), onUndo: vi.fn(), canUndo: false, more: false, onMore: vi.fn(), onClose: vi.fn(),
});

describe('MarkTools on a phone', () => {
  it('sits at the top, over the piece', () => {
    render(<MarkTools {...props(true)} />);
    const bar = screen.getByRole('toolbar', { name: 'Drawing tools' });
    expect(bar.className).toMatch(/\babsolute\b/);
    expect(bar.className).toMatch(/\btop-0\b/);
  });

  it('hides the tools while the piece turns and shows only the short hint', () => {
    const view = render(<MarkTools {...props(false)} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Stop to draw')).toBeTruthy();
    view.rerender(<MarkTools {...props(true)} />);
    for (const name of ['Circle', 'Arrow', 'Point', 'Undo', 'More']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.queryByText('Stop to draw')).toBeNull();
  });

  it('opens More under the tools, not off the top of the screen', () => {
    render(<MarkTools {...props(true)} more />);
    const panel = screen.getByRole('button', { name: 'Pen' }).closest('div[class*="absolute"]');
    expect(panel?.className).toMatch(/top-full/);
  });
});

describe('MarkTools on a desktop', () => {
  it('keeps the tools on screen, greyed while the piece turns', () => {
    render(<MarkTools {...props(false, false)} />);
    expect((screen.getByRole('button', { name: 'Circle' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
