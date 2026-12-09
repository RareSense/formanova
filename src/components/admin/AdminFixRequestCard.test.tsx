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

  it('puts the edited words beside the original ones', () => {
    show(cadImproveRun().input_payload);
    const row = screen.getByRole('row', { name: /Words/ });
    expect(row.textContent).toContain('make the band thinner');
    expect(row.textContent).toContain('a ring with a thinner band');
    expect(screen.getByRole('row', { name: /Weight/ }).textContent).toContain('Not on record');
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
