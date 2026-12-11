import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  it('lists surveys with people and call counts', async () => {
    renderPage();
    const item = (await screen.findAllByRole('button', { name: /CAD users/ }))[0];
    await waitFor(() => expect(item.textContent).toContain('1 person · 2 calls'));
  });

  it('a new survey saves by itself once it has a name and a goal (no Save button)', async () => {
    vi.mocked(saveCampaign).mockImplementation(async (c) => ({ ...c, updated_at: 'now' }));
    renderPage();
    await screen.findAllByRole('button', { name: /CAD users/ });
    fireEvent.click(screen.getAllByRole('button', { name: 'New survey' })[0]);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByText('Not saved · Add a name')).toBeTruthy();
    const name = screen.getByLabelText('Name');
    fireEvent.change(name, { target: { value: 'Retailers' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.change(screen.getByLabelText('Goal'), { target: { value: 'How they reorder' } });
    fireEvent.click(screen.getByRole('button', { name: /Add question/ }));
    fireEvent.change(screen.getByLabelText('Question 1'), { target: { value: 'When did you last reorder?' } });
    expect(saveCampaign).not.toHaveBeenCalled();
    await waitFor(() => expect(saveCampaign).toHaveBeenCalledTimes(1), { timeout: 3000 });
    const sent = vi.mocked(saveCampaign).mock.calls[0][0];
    expect(sent).toMatchObject({ name: 'Retailers', goal: 'How they reorder', questions: [{ text: 'When did you last reorder?', must: true, group: 1 }] });
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Retailers/ }).length).toBeGreaterThan(0);
  });

  it('shows the owner\'s CAD users questions in their four sections, verbatim, as plain editable rows', async () => {
    renderPage('/admin/ruby-surveys?c=cmp_1&tab=setup');
    const sections = await screen.findAllByRole('region', { name: /Section \d/ });
    expect(sections.map((g) => within(g).getAllByRole('textbox').length)).toEqual([3, 1, 2, 4]);
    expect((within(sections[3]).getByLabelText('Question 8') as HTMLTextAreaElement).value)
      .toBe('Did you notice the IMPROVE button? Did you use it? Why, or why not?');
    fireEvent.click(within(sections[1]).getByRole('button', { name: /Add question/ }));
    expect(within(screen.getAllByRole('region', { name: /Section \d/ })[1]).getAllByRole('textbox')).toHaveLength(2);
  });

  it('reorders a question from its handle with the arrow keys, across sections', async () => {
    renderPage('/admin/ruby-surveys?c=cmp_1&tab=questions');
    const handle = await screen.findByRole('button', { name: /Move question 4\./ });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    const sections = screen.getAllByRole('region', { name: /Section \d/ });
    expect(sections.map((g) => within(g).getAllByRole('textbox').length)).toEqual([4, 2, 4]);
  });

  it('people: a table with status and last call; copy waits until the person is saved', async () => {
    renderPage('/admin/ruby-surveys?c=cmp_1&tab=people');
    const row = (await screen.findByRole('button', { name: 'Edit Sam Lee' })).closest('[role="row"]') as HTMLElement;
    expect(row.textContent).toContain('Called');
    expect((within(row).getByRole('button', { name: "Copy Sam Lee's link" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Add person/ }));
    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByLabelText('Name'), { target: { value: 'Ana' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    expect((screen.getByRole('button', { name: "Copy Ana's link" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('calls: list beside the open call; summary, answers, then the transcript on request', async () => {
    renderPage('/admin/ruby-surveys?c=cmp_1&tab=calls');
    const calls = await screen.findByRole('navigation', { name: 'Calls' });
    await waitFor(() => expect(within(calls).getAllByRole('button')).toHaveLength(2));
    expect(within(calls).getByText('g@x.com')).toBeTruthy();
    fireEvent.click(within(calls).getByRole('button', { name: /Sam Lee.*5:30/ }));
    expect(screen.getByText('Uses a studio.')).toBeTruthy();
    expect(screen.getByText('A studio.')).toBeTruthy();
    expect(screen.queryByText('Shall we continue?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Transcript/ }));
    expect(screen.getByText('Shall we continue?')).toBeTruthy();
    expect(screen.getByText('No recording.')).toBeTruthy();
  });
});
