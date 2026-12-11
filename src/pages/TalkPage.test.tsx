import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { openSurvey } from '@/lib/ruby-survey-api';
import TalkPage from './TalkPage';

vi.mock('@/lib/ruby-survey-api', () => ({ openSurvey: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/components/ruby-survey/SurveyCallScreen', () => ({
  SurveyCallScreen: (p: { personName: string | null; maxMinutes: number; startLanguage: string }) =>
    <p>call {p.personName} {p.maxMinutes} {p.startLanguage}</p>,
}));

const TOKEN = 'Qx3vT0kq8Zr2Lm9Wn4Yb7Hc1Pd6Fs5Ja0Ue2Ri8OtVg';
function renderAt(token: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/survey/${token}`]}>
        <Routes><Route path="/survey/:token" element={<TalkPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('/survey/:token', () => {
  it('a malformed link never asks the server', () => {
    renderAt('short');
    expect(screen.getByText('Link not active')).toBeTruthy();
    expect(openSurvey).not.toHaveBeenCalled();
  });

  it('an unknown or paused link says so', async () => {
    vi.mocked(openSurvey).mockResolvedValue({ found: false, closed: false, personName: null, language: 'en', maxMinutes: 10 });
    renderAt(TOKEN);
    expect(await screen.findByText('Link not active')).toBeTruthy();
  });

  it('a closed survey gets a polite message', async () => {
    vi.mocked(openSurvey).mockResolvedValue({ found: false, closed: true, personName: null, language: 'en', maxMinutes: 10 });
    renderAt(TOKEN);
    expect(await screen.findByText('This survey is closed.')).toBeTruthy();
    expect(screen.getByText('Thank you for your time.')).toBeTruthy();
    expect(document.title).toBe('Quick chat · Formanova');
  });

  it('an open link starts the call screen with the greeting bits only', async () => {
    vi.mocked(openSurvey).mockResolvedValue({ found: true, closed: false, personName: 'Sam', language: 'en', maxMinutes: 8 });
    renderAt(TOKEN);
    expect(await screen.findByText('call Sam 8 en')).toBeTruthy();
    expect(openSurvey).toHaveBeenCalledWith(TOKEN);
  });
});
