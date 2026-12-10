import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { cadImproveRun } from '@/lib/admin-workflow-views/__fixtures__/runs';
import { AdminFixRequestCard } from './AdminFixRequestCard';

vi.mock('@/components/admin/workflow-view/ImageThumb', () => ({
  ImageThumb: ({ url, label }: { url: string | null; label: string }) => <figure aria-label={label} data-url={url ?? ''} />,
}));

const show = (payload: unknown) => render(<MemoryRouter><AdminFixRequestCard inputPayload={payload} /></MemoryRouter>);

describe('AdminFixRequestCard', () => {
  it('shows the improvement request from the improve fixture', () => {
    show(cadImproveRun().input_payload);
    expect(screen.getByRole('heading', { name: 'Improvement request' })).toBeTruthy();
    const changes = within(screen.getByRole('region', { name: 'Changes' }));
    expect(changes.getByText(/thinner band/)).toBeTruthy();
    expect(changes.getByText('Marked on the 3D view')).toBeTruthy();
    expect(changes.getByLabelText('Change 1: marked picture').getAttribute('data-url')).toMatch(/artifacts/);
    expect(within(screen.getByRole('region', { name: 'Added pictures' })).getByText('like this')).toBeTruthy();
  });

  // Owner 2026-12-10: their comment on a marked picture and a photo marked removed show on the card.
  it('shows a comment under its change on its own line, and a photo marked removed', () => {
    const payload = structuredClone(cadImproveRun().input_payload) as { payload: { fix_request: { changes: { text: string; source: string }[] } } };
    payload.payload.fix_request.changes[0].text = 'thinner band\nComment: only the left side';
    payload.payload.fix_request.changes.push({ text: 'Removed picture 2: do not use their photo 2.', source: 'words' });
    show(payload);
    const changes = within(screen.getByRole('region', { name: 'Changes' }));
    const first = changes.getByText(/Comment: only the left side/);
    expect(first.className).toMatch(/whitespace-pre-line/);
    expect(changes.getByText(/Removed picture 2: do not use their photo 2\./)).toBeTruthy();
  });

  it('puts the edited words beside the original ones', () => {
    show(cadImproveRun().input_payload);
    const row = screen.getByRole('row', { name: /Words/ });
    expect(row.textContent).toContain('make the band thinner');
    expect(row.textContent).toContain('a ring with a thinner band');
    expect(screen.getByRole('row', { name: /Weight/ }).textContent).toContain('Not on record');
  });

  it('shows an edited piece and dimensions as their own rows, original beside the edit', () => {
    show({ payload: {
      user_description: 'a pear ring, US 7', jewelry_type: 'ring',
      fix_request: { schema: 1, changes: [{ text: 'Dimensions: US 7 -> US 8', source: 'words' }],
        edited_request: { words: 'a pear ring, US 7\n\nPiece: Necklace\nDimensions: US 8, 2 mm wide' } },
    } });
    const dims = screen.getByRole('row', { name: /Dimensions/ });
    expect(dims.textContent).toContain('US 7');
    expect(dims.textContent).toContain('US 8, 2 mm wide');
    const piece = screen.getByRole('row', { name: /Piece/ });
    expect(piece.textContent).toContain('Ring');
    expect(piece.textContent).toContain('Necklace');
    expect(screen.queryByRole('row', { name: /^Words/ })).toBeNull();
  });

  it('names the call it came from', () => {
    show(cadImproveRun().input_payload);
    expect(screen.getByText('fix-1')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Ruby calls' }).getAttribute('href')).toBe('/admin/ruby-calls');
  });

  it('is absent for a run with no request, and the heading says Improvement, never Fix', () => {
    const { container } = show({ payload: { user_description: 'x' } });
    expect(container.textContent).toBe('');
    show(cadImproveRun().input_payload);
    expect(screen.queryByText(/\bfix\b/i, { selector: 'h2, h3, th, p' })).toBeNull();
  });
});
