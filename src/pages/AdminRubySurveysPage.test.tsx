import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listCampaigns, listSurveyCalls, saveCampaign } from '@/lib/ruby-survey-api';
import { blankCampaign, type SurveyCampaign } from '@/lib/ruby-survey/campaign';
import type { SurveyCallRow } from '@/lib/ruby-survey/survey-calls';
import AdminRubySurveysPage from './AdminRubySurveysPage';

vi.setConfig({ testTimeout: 15_000 });
vi.mock('@/lib/ruby-survey-api', () => ({ listCampaigns: vi.fn(), listSurveyCalls: vi.fn(), saveCampaign: vi.fn() }));

const campaign = (): SurveyCampaign => ({
  ...blankCampaign(), id: 'cmp_1', name: 'Jewellers Q4', goal: 'Learn about photos',
  questions: [{ id: 'q1', text: 'How did you get your last photos?', must: true }],
  invites: [{ id: 'inv_1', name: 'Sam Lee', role: 'Owner', context: '', extra_questions: [], avoid: '', token: blankCampaign().link_token, status: 'active' }],
});
const call = (over: Partial<SurveyCallRow> = {}): SurveyCallRow => ({
  workflowId: 'wf-1', status: 'completed', campaignId: 'cmp_1', inviteId: 'inv_1', personName: 'Sam Lee', accountEmail: 's@x.com',
  startedAt: '2026-12-11T09:00:00Z', durationSeconds: 330, reason: 'ruby_closed', token: null, recording: null,
  turns: [{ role: 'ruby', text: 'Shall we continue?' }, { role: 'client', text: 'Yes' }],
  answers: [{ questionId: 'q1', question: 'How did you get your last photos?', status: 'answered', answer: 'A studio.' }],
  summary: 'Uses a studio.', ...over,
});

function renderPage(path = '/admin/ruby-surveys') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/admin/ruby-surveys" element={<AdminRubySurveysPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(listCampaigns).mockResolvedValue([campaign()]);
  vi.mocked(listSurveyCalls).mockResolvedValue([call(), call({ workflowId: 'wf-2', inviteId: null, personName: null, accountEmail: 'g@x.com' })]);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('Ruby surveys admin', () => {
  it('lists campaigns with people and call counts', async () => {
    renderPage();
    const item = await screen.findByRole('button', { name: /Jewellers Q4/ });
    await waitFor(() => expect(item.textContent).toContain('1 people · 2 calls'));
  });

  it('a new survey saves only once it has a name and a goal', async () => {
    vi.mocked(saveCampaign).mockImplementation(async (c) => ({ ...c, updated_at: 'now' }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /New/ }));
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.getByText('Add a name · Add a goal')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Retailers' } });
    fireEvent.change(screen.getByLabelText('Goal'), { target: { value: 'How they reorder' } });
    fireEvent.click(screen.getByRole('button', { name: /Add question/ }));
    fireEvent.change(screen.getByLabelText('Question 1'), { target: { value: 'When did you last reorder?' } });
    await act(async () => { fireEvent.click(save); });
    const sent = vi.mocked(saveCampaign).mock.calls[0][0];
    expect(sent).toMatchObject({ name: 'Retailers', goal: 'How they reorder', questions: [{ text: 'When did you last reorder?', must: true }] });
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retailers/ })).toBeTruthy();
  });

  it('copy buttons wait for a save', async () => {
    renderPage('/admin/ruby-surveys?c=cmp_1&tab=people');
    await screen.findByText('General link');
    const copies = screen.getAllByRole('button', { name: /Copy/ }) as HTMLButtonElement[];
    expect(copies.every((b) => !b.disabled)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    fireEvent.change(screen.getByLabelText('Company / role'), { target: { value: 'Founder' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Save first, then copy links.')).toBeTruthy();
    expect((screen.getAllByRole('button', { name: /Copy/ }) as HTMLButtonElement[]).every((b) => b.disabled)).toBe(true);
  });

  it('calls per person, then one call with summary, answers and words', async () => {
    renderPage('/admin/ruby-surveys?c=cmp_1&tab=calls');
    const group = await screen.findByRole('group', { name: 'Person' });
    await waitFor(() => expect(within(group).getByRole('button', { name: /All/ }).textContent).toContain('2'));
    fireEvent.click(within(group).getByRole('button', { name: /General link/ }));
    expect(screen.getByText('g@x.com')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Sam Lee.*5:30/ })).toBeNull();
    fireEvent.click(within(group).getByRole('button', { name: /Sam Lee/ }));
    fireEvent.click(screen.getByRole('button', { name: /Sam Lee.*5:30/ }));
    expect(screen.getByText('Uses a studio.')).toBeTruthy();
    expect(screen.getByText('A studio.')).toBeTruthy();
    expect(screen.getByText('Shall we continue?')).toBeTruthy();
    expect(screen.getByText('No recording.')).toBeTruthy();
  });
});
