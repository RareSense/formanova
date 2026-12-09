/** The phone toolbar keeps one height whether the tools are greyed or not, so the piece above never resizes (a resize counts as moving). */
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MarkTools, type MarkToolsProps } from './MarkTools';

const props = (enabled: boolean): MarkToolsProps => ({
  phone: true, enabled, hint: 'Stop turning to draw', drawing: false, tool: 'circle', onTool: vi.fn(), colour: '#22c55e',
  onColour: vi.fn(), thick: false, onThick: vi.fn(), onUndo: vi.fn(), canUndo: false, more: false, onMore: vi.fn(), onClose: vi.fn(),
});
const shape = (bar: HTMLElement) => [...bar.children].map((el) => `${el.tagName}`).join(',');

describe('MarkTools on a phone', () => {
  it('has the same rows greyed and awake; only the hint is hidden', () => {
    const greyed = render(<MarkTools {...props(false)} />);
    const before = shape(greyed.getByRole('toolbar'));
    expect(greyed.getByText('Stop turning to draw').className).not.toContain('invisible');
    greyed.rerender(<MarkTools {...props(true)} />);
    expect(shape(greyed.getByRole('toolbar'))).toBe(before);
    expect(greyed.getByText('Stop turning to draw').className).toContain('invisible');
  });
});
