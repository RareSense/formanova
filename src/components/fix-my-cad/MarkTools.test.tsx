/**
 * Phone (owner 2026-12-10): the tools sit at the top, in their own strip above the piece (never over it, so no part
 * of the piece is hidden), and are hidden while it turns; only the short hint shows then. The strip keeps one
 * height either way, so showing or hiding the tools never resizes the piece (a resize counts as moving).
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MarkTools, type MarkToolsProps } from './MarkTools';

const props = (enabled: boolean, phone = true): MarkToolsProps => ({
  phone, enabled, hint: 'Stop to draw', drawing: false, tool: 'circle', onTool: vi.fn(), colour: '#22c55e',
  onColour: vi.fn(), thick: false, onThick: vi.fn(), onUndo: vi.fn(), canUndo: false, more: false, onMore: vi.fn(), onClose: vi.fn(),
});

describe('MarkTools on a phone', () => {
  it('sits in its own strip, not over the piece', () => {
    render(<MarkTools {...props(true)} />);
    const bar = screen.getByRole('toolbar', { name: 'Drawing tools' });
    expect(bar.className).not.toMatch(/\babsolute\b/);
    expect(bar.className).toMatch(/\bshrink-0\b/);
  });

  it('keeps the same strip height with the tools hidden or shown', () => {
    const view = render(<MarkTools {...props(false)} />);
    const hidden = screen.getByRole('toolbar', { name: 'Drawing tools' }).className.match(/\bh-\[\d+px\]/)?.[0];
    view.rerender(<MarkTools {...props(true)} />);
    const shown = screen.getByRole('toolbar', { name: 'Drawing tools' }).className.match(/\bh-\[\d+px\]/)?.[0];
    expect(hidden).toBeTruthy();
    expect(shown).toBe(hidden);
  });

  it('hides the tools while the piece turns and shows only the short hint', () => {
    const view = render(<MarkTools {...props(false)} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Stop to draw')).toBeTruthy();
    view.rerender(<MarkTools {...props(true)} />);
    for (const name of ['Circle', 'Arrow', 'Point', 'Text', 'Undo', 'More']) expect(screen.getByRole('button', { name })).toBeTruthy();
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

// Owner 2026-12-10: Text moves onto the main row; Pen, Eraser and the colours stay under More.
describe('MarkTools: Text on the main row', () => {
  it('shows Text without More, and Pen, Eraser and colours only under More', () => {
    const view = render(<MarkTools {...props(true, false)} />);
    expect(screen.getByRole('button', { name: 'Text' })).toBeTruthy();
    for (const name of ['Pen', 'Eraser', 'Green']) expect(screen.queryByRole('button', { name })).toBeNull();
    view.rerender(<MarkTools {...props(true, false)} more />);
    for (const name of ['Pen', 'Eraser', 'Thick', 'Green']) expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  it('keeps the phone row to seven buttons that share the width (no swiping)', () => {
    render(<MarkTools {...props(true)} />);
    const row = screen.getByRole('button', { name: 'Text' }).parentElement!;
    expect(row.querySelectorAll('button')).toHaveLength(7);
    expect(row.className).not.toMatch(/overflow-x-auto/);
    expect(screen.getByRole('button', { name: 'Text' }).className).toMatch(/flex-1/);
  });
});
