import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Panel } from '@/lib/ruby-call/panels';
import { RubyStage } from './RubyPanels';

const show = (panel: Panel) => {
  const writeText = vi.fn(async () => {});
  Object.assign(navigator, { clipboard: { writeText } });
  render(<RubyStage panel={panel} onClose={() => {}} onUpload={async () => []} onLink={() => {}} onLinkTyping={() => {}} />);
  return writeText;
};

describe('every text Ruby puts on screen can be copied (owner, 2026-12-07)', () => {
  it('a drafted message', () => {
    const writeText = show({ id: 'p1', kind: 'text', title: 'Your email', text: 'Hello,\nThanks' });
    fireEvent.click(screen.getByRole('button', { name: 'Copy Your email' }));
    expect(writeText).toHaveBeenCalledWith('Hello,\nThanks');
  });

  it('the team contact', () => {
    const writeText = show({ id: 'p2', kind: 'contact', title: 'Talk to the FormaNova team' });
    fireEvent.click(screen.getByRole('button', { name: 'Copy email address' }));
    expect(writeText).toHaveBeenCalledWith('studio@formanova.ai');
  });

  it('a list and a table', () => {
    const list = show({ id: 'p3', kind: 'list', title: 'Next steps', items: ['One', 'Two'] });
    fireEvent.click(screen.getByRole('button', { name: 'Copy Next steps' }));
    expect(list).toHaveBeenCalledWith('One\nTwo');
    const table = show({ id: 'p4', kind: 'table', title: 'Packs', columns: ['Pack', 'Price'], rows: [['Essential', '$14']] });
    fireEvent.click(screen.getByRole('button', { name: 'Copy Packs' }));
    expect(table).toHaveBeenCalledWith('Pack\tPrice\nEssential\t$14');
  });
});
