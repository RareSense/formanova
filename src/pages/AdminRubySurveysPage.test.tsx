import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listCampaigns, listSurveyCalls, saveCampaign } from '@/lib/ruby-survey-api';
import { blankCampaign, type SurveyCampaign } from '@/lib/ruby-survey/campaign';
import { OWNER_EXAMPLES } from '@/lib/ruby-survey/examples';
import type { SurveyCallRow } from '@/lib/ruby-survey/survey-calls';
import AdminRubySurveysPage from './AdminRubySurveysPage';

vi.setConfig({ testTimeout: 15_000 });
vi.mock('@/lib/ruby-survey-api', () => ({ listCampaigns: vi.fn(), listSurveyCalls: vi.fn(), saveCampaign: vi.fn() }));

const campaign = (): SurveyCampaign => ({
  ...blankCampaign(), id: 'cmp_1', name: 'CAD users', goal: 'How people really use their Formanova CAD',
  questions: OWNER_EXAMPLES[0].questions,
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
  it('lists survey types with link and call counts', async () => {
    renderPage();
    const item = await screen.findByRole('button', { name: /CAD users/ });
    await waitFor(() => expect(item.textContent).toContain('1 links · 2 calls'));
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
    expect(sent).toMatchObject({ name: 'Retailers', goal: 'How they reorder', questions: [{ text: 'When did you last reorder?', must: true, group: 1 }] });
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retailers/ })).toBeTruthy();
  });

  it('shows the owner\'s CAD users questions in their four groups, verbatim', async () => {
    renderPage('/admin/ruby-surveys?c=cmp_1&tab=setup');
    const groups = await screen.findAllByRole('region', { name: /Group \d/ });
    expect(groups.map((g) => within(g).getAllByRole('textbox').length)).toEqual([3, 1, 2, 4]);
    expect((within(groups[3]).getByLabelText('Question 8') as HTMLTextAreaElement).value)
      .toBe('Did you notice the IMPROVE button? Did you use it? Why, or why not?');
    fireEvent.click(within(groups[1]).getByRole('button', { name: /Question/ }));
    expect(within(screen.getAllByRole('region', { name: /Group \d/ })[1]).getAllByRole('textbox')).toHaveLength(2);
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
