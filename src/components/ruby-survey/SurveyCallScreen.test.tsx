/** The participant's survey call with a fake call engine: the side card, typing, the time limit and the save. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ToolRunner } from '@/lib/ruby-call/delegation';
import type { CallCallbacks, CallTurn, StartOptions, WebRTCCall } from '@/lib/ruby-call/webrtc-call';
import { TIME_UP_NOTE } from '@/lib/ruby-survey/useSurveyCall';
import { SurveyCallScreen } from './SurveyCallScreen';

vi.mock('@/components/sales/RubyOrb', () => ({ RubyOrb: () => <div data-testid="orb" /> }));
const saved = vi.hoisted(() => vi.fn(async (_owner: string, _record: Record<string, unknown>) => true));
vi.mock('@/lib/ruby-survey/survey-call-record', async (original) => ({
  ...(await original<typeof import('@/lib/ruby-survey/survey-call-record')>()),
  saveSurveyCall: saved, saveSurveyCallOnPageHide: vi.fn(), retrySurveyCalls: vi.fn(async () => 0),
}));

let engine: ReturnType<typeof fakeEngine>;
let sessionArgs: Record<string, unknown> | null = null;
function fakeEngine(callbacks: CallCallbacks) {
  const turns: CallTurn[] = [];
  const fake = {
    run: null as unknown as ToolRunner,
    notes: [] as string[],
    typed: [] as string[],
    start: vi.fn(async (options: StartOptions) => {
      fake.run = options.runTool!;
      await options.createSession({ sdp: 'offer', language: options.language });
      callbacks.onState?.('live');
    }),
    getTurns: () => turns,
    appendInstruction: (t: string) => { fake.notes.push(t); return true; },
    sendUserText: (t: string) => { fake.typed.push(t); return true; },
    toggleMute: vi.fn(),
    end: vi.fn(async () => { callbacks.onEnded?.({ turns: [...turns], reason: 'user' }); }),
    endAfterGoodbye: vi.fn(() => { callbacks.onEnded?.({ turns: [...turns], reason: 'ruby_closed' }); }),
    says: (role: 'client' | 'ruby', text: string) => {
      turns.push({ role, text, start_ms: null, end_ms: null });
      callbacks.onTranscript?.([...turns]);
    },
  };
  return fake;
}
const recorder = () => ({ prepare: vi.fn(), start: vi.fn(), addRemote: vi.fn(), setUploader: vi.fn(), stop: vi.fn(async () => {}),
  summary: () => ({ mime: 'audio/webm', final_sha256: null, parts: [] }), pageHide: vi.fn(), pageShow: vi.fn() });

function renderCall(maxMinutes = 8) {
  return render(
    <SurveyCallScreen token="tok" userId="u1" personName="Sam" maxMinutes={maxMinutes} startLanguage="en"
      seams={{
        createCall: (cb) => { engine = fakeEngine(cb); return engine as unknown as WebRTCCall; },
        createSession: async (args) => { sessionArgs = args as unknown as Record<string, unknown>; return { sdp: 'answer' }; },
        createRecorder: recorder as never,
      }} />,
  );
}
const startCall = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: /start/i })); }); };

afterEach(() => { cleanup(); vi.useRealTimers(); saved.mockClear(); sessionArgs = null; });

describe('survey call screen', () => {
  it('greets by first name and starts the call with the link token', async () => {
    renderCall();
    expect(screen.getByText('Hi Sam')).toBeTruthy();
    // Owner 2026-12-12: the page shows only the greeting and Start; Ruby explains the call herself.
    expect(screen.queryByText(/About \d+ min/)).toBeNull();
    expect(screen.queryByText(/quick chat/i)).toBeNull();
    expect(document.body.textContent).not.toMatch(/Ruby/);
    await startCall();
    expect(sessionArgs).toMatchObject({ token: 'tok', language: 'en' });
    expect(screen.getByRole('status').textContent).toBe('Live');
  });

  it('shows a side card only while Ruby shows something', async () => {
    renderCall();
    await startCall();
    expect(screen.queryByRole('complementary')).toBeNull();
    await act(async () => { engine.run('show_on_side', { title: 'Key points', items: ['Uses a studio', 'Cost hurts'] }); });
    expect(screen.getByRole('complementary', { name: 'Key points' }).textContent).toContain('Cost hurts');
    await act(async () => { engine.run('clear_side', {}); });
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('takes typed words during the call', async () => {
    renderCall();
    await startCall();
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
    fireEvent.change(screen.getByLabelText('Type a message'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(engine.typed).toEqual(['hello']);
  });

  it('saves the call with its words when Ruby ends it', async () => {
    renderCall();
    await startCall();
    act(() => { engine.says('ruby', 'Shall we continue?'); engine.says('client', 'Yes'); });
    await act(async () => { engine.run('end_call', { reason: 'done' }); });
    expect(screen.getByText('Thank you.')).toBeTruthy();
    expect(saved).toHaveBeenCalledTimes(1);
    const [owner, record] = saved.mock.calls[0];
    expect(owner).toBe('u1');
    expect(record).toMatchObject({ purpose: 'survey', token: 'tok', reason: 'ruby_closed',
      turns: [{ role: 'ruby', text: 'Shall we continue?' }, { role: 'client', text: 'Yes' }] });
  });

  it('tells Ruby when the time is up, then hangs up a minute later', async () => {
    vi.useFakeTimers();
    renderCall(1);
    await startCall();
    act(() => { engine.says('client', 'hi'); });
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(engine.notes).toEqual([TIME_UP_NOTE]);
    await act(async () => { vi.advanceTimersByTime(60_000); });
    expect(engine.end).toHaveBeenCalled();
    expect(saved.mock.calls[0][1]).toMatchObject({ reason: 'time_up' });
  });
});
