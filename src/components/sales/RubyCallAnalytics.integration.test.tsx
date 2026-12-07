/**
 * Integration: a whole Ruby call through the real dialog, hook, call tools and posthog-events,
 * with only the network, the WebRTC engine, the recorder and posthog-js faked. Checks the funnel
 * events fire once each, in order, with the right numbers, and never carry personal data.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RubyCallDialog } from './RubyCallDialog';
import { DoneForYouCard } from '@/components/pricing/DoneForYouCard';
import type { CallCallbacks, StartOptions, WebRTCCall } from '@/lib/ruby-call/webrtc-call';
import type { CallRecorder } from '@/lib/ruby-call/call-recorder';
import { SCREEN_CLAIM_NOTE } from '@/lib/ruby-call/screen-claims';

vi.mock('posthog-js', () => ({
  default: { capture: vi.fn(), people: { set: vi.fn(), set_once: vi.fn() }, identify: vi.fn(), reset: vi.fn(), __loaded: true },
}));
import posthog from 'posthog-js';

let mockUser: { id: string; email: string; full_name: string } | null = null;
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));

const QUOTE = {
  approved: true,
  last_offer: false,
  client: {
    totalCents: 3400,
    turnaroundLabel: 'Standard',
    lines: [{ label: 'E-commerce image, 2K', quantity: 5, unitPrice: '$6.80', lineTotal: '$34.00' }],
  },
};
const api = vi.hoisted(() => ({
  getLanguages: vi.fn(),
  startVoiceSession: vi.fn(),
  callAudioUploader: vi.fn(() => 'uploader'),
  runQuote: vi.fn(),
  runNegotiate: vi.fn(),
}));
vi.mock('@/lib/ruby-call/sales-call-api', async (orig) => ({ ...(await orig<typeof import('@/lib/ruby-call/sales-call-api')>()), ...api }));
const pay = vi.hoisted(() => ({
  createPaymentLink: vi.fn(async () => ({ url: 'https://pay/x', simulated: false, linkId: 'pl_1' })),
  paymentLinkStatus: vi.fn(),
}));
vi.mock('@/lib/ruby-call/payment-link', async (orig) => ({ ...(await orig<typeof import('@/lib/ruby-call/payment-link')>()), ...pay }));
const uploads = vi.hoisted(() => ({ uploadClientFile: vi.fn() }));
vi.mock('@/lib/ruby-call/client-uploads', async (orig) => ({ ...(await orig<typeof import('@/lib/ruby-call/client-uploads')>()), ...uploads }));
vi.mock('@/lib/ruby-call/post-call-save', () => ({
  saveCallRecord: vi.fn(async () => true),
  keepLocally: vi.fn(),
  saveOnPageHide: vi.fn(),
  retryUnsavedCalls: vi.fn(async () => 0),
}));
const memory = vi.hoisted(() => ({ fetchPastCalls: vi.fn(async (): Promise<unknown[]> => []) }));
vi.mock('@/lib/ruby-call/call-memory', async (orig) => ({
  openPastLink: (await orig<typeof import('@/lib/ruby-call/call-memory')>()).openPastLink,
  fetchPastCalls: memory.fetchPastCalls,
  callerContext: () => ({ timezone: 'Asia/Karachi', local_time: 't', browser_language: 'en-US' }),
}));

function fakes() {
  let cbs: CallCallbacks = {};
  const engine = {
    start: vi.fn(async (_o: StartOptions) => {}),
    end: vi.fn(async () => {}),
    toggleMute: vi.fn(),
    appendInstruction: vi.fn((_content: string) => true),
    endAfterGoodbye: vi.fn(),
    getTurns: () => [],
    getState: () => 'live',
  };
  const recorder = {
    prepare: vi.fn(),
    start: vi.fn(),
    addRemote: vi.fn(),
    setUploader: vi.fn(),
    stop: vi.fn(async () => null),
    summary: vi.fn(() => null),
    remoteLevel: () => 0,
    localLevel: () => 0,
    pageHide: vi.fn(),
    pageShow: vi.fn(),
  };
  return {
    engine,
    recorder,
    createCall: (c: CallCallbacks) => {
      cbs = c;
      return engine as unknown as WebRTCCall;
    },
    cbs: () => cbs,
    opts: () => engine.start.mock.calls[0][0],
  };
}

const rubyCalls = () => vi.mocked(posthog.capture).mock.calls.filter((c) => String(c[0]).startsWith('ruby_'));
const events = () => rubyCalls().map((c) => c[0]);
const propsOf = (name: string) => rubyCalls().find((c) => c[0] === name)?.[1] as Record<string, unknown>;

function renderCall(f: ReturnType<typeof fakes>) {
  render(
    <RubyCallDialog open onOpenChange={vi.fn()} createCall={f.createCall} createRecorder={() => f.recorder as unknown as CallRecorder} />,
  );
}

describe('Ruby call analytics (integration)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'u1', email: 'asha@brand.com', full_name: 'Asha' };
    api.getLanguages.mockResolvedValue([{ code: 'en', name: 'English' }]);
    api.runQuote.mockResolvedValue(QUOTE);
    api.startVoiceSession.mockResolvedValue({ sdp: 'a', greeting: null, callSessionId: 'cs1', workflowId: 'wf1' });
  });

  it('the pricing card button records the click, signed in or not', () => {
    const onOpen = vi.fn();
    const { unmount } = render(
      <MemoryRouter>
        <DoneForYouCard onOpenCall={onOpen} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Get my price' }));
    unmount();
    mockUser = null;
    render(
      <MemoryRouter>
        <DoneForYouCard onOpenCall={onOpen} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Get my price' }));
    expect(rubyCalls().map((c) => [c[0], c[1]])).toEqual([
      ['ruby_cta_clicked', { signed_in: true }],
      ['ruby_cta_clicked', { signed_in: false }],
    ]);
  });

  const PAID = { status: 'paid', paidAt: '2026-11-06T12:00:00Z' };
  const OPEN = { status: 'open', paidAt: null };
  const ORDER = { lines: [{ productId: 'ecommerce-2k', quantity: 5 }] };

  async function liveCall() {
    const f = fakes();
    renderCall(f);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    await waitFor(() => expect(f.engine.start).toHaveBeenCalled());
    await act(async () => {
      await f.opts().createSession({ sdp: 'offer', language: 'en' });
    });
    act(() => f.cbs().onState?.('live'));
    return f;
  }
  const tool = async (f: ReturnType<typeof fakes>, name: string, args: Record<string, unknown> = {}) => {
    let out: Record<string, unknown> = {};
    await act(async () => {
      out = (await f.opts().runTool!(name, args)) as Record<string, unknown>;
    });
    return out;
  };
  const hangUp = (f: ReturnType<typeof fakes>) =>
    act(async () => {
      await f.cbs().onEnded?.({ turns: [], reason: 'user' } as never);
    });
  const setHidden = (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
  };
  const paidNotes = (f: ReturnType<typeof fakes>) =>
    f.engine.appendInstruction.mock.calls.filter((c) => c[0].includes('payment was received')).length;
  const savedRecords = async () => {
    const { saveCallRecord } = await import('@/lib/ruby-call/post-call-save');
    return vi.mocked(saveCallRecord).mock.calls.map((c) => c[1] as { ended_at: string; payment?: Record<string, unknown> });
  };
  const PAST = [
    { date: 'd', lead: {}, transcript: 'Client: bye', uploads: 0, links: 0, payment: { link_id: 'pl_old', status: 'open', total: '$285.00' } },
  ];

  it('a returning caller with an unpaid link from the last call: no check until they ask, then Ruby hears it is paid', async () => {
    memory.fetchPastCalls.mockResolvedValueOnce(PAST);
    pay.paymentLinkStatus.mockResolvedValue(PAID);
    const f = await liveCall();
    expect(pay.paymentLinkStatus).not.toHaveBeenCalled();
    expect(await tool(f, 'check_payment')).toMatchObject({ payment: 'paid' });
    expect(pay.paymentLinkStatus).toHaveBeenCalledWith('pl_old');
    expect(events()).toContain('ruby_payment_received');
    await hangUp(f);
    expect(pay.paymentLinkStatus).toHaveBeenCalledTimes(1);
  });

  it('a call with no new link and no payment question makes no check, even with an old unpaid link', async () => {
    memory.fetchPastCalls.mockResolvedValueOnce(PAST);
    const f = await liveCall();
    setHidden(true);
    setHidden(false);
    await hangUp(f);
    expect(pay.paymentLinkStatus).not.toHaveBeenCalled();
  });

  it('a link made on the call is checked once on return after opening it, and the screen and record show paid', async () => {
    pay.paymentLinkStatus.mockResolvedValue(PAID);
    const f = await liveCall();
    await tool(f, 'send_payment_link', ORDER);
    setHidden(true);
    setHidden(false); // switched away without opening the link
    expect(pay.paymentLinkStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: /Pay now/ }));
    for (let i = 0; i < 3; i++) {
      setHidden(true);
      setHidden(false);
    }
    expect(await screen.findByText(/Paid\. Your project has started/)).toBeInTheDocument();
    expect(pay.paymentLinkStatus).toHaveBeenCalledTimes(1);
    expect(paidNotes(f)).toBe(1);
    await hangUp(f);
    expect(pay.paymentLinkStatus).toHaveBeenCalledTimes(1);
    expect((await savedRecords()).map((r) => r.payment?.status)).toEqual(['paid']);
  });

  it('copying the link and coming back to the window also checks once', async () => {
    pay.paymentLinkStatus.mockResolvedValue(OPEN);
    const f = await liveCall();
    await tool(f, 'send_payment_link', ORDER);
    fireEvent.click(screen.getByRole('button', { name: 'Copy link for payment 1' }));
    act(() => void window.dispatchEvent(new Event('blur')));
    act(() => void window.dispatchEvent(new Event('focus')));
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(pay.paymentLinkStatus).toHaveBeenCalledTimes(1);
  });

  it('asked and not paid yet: Ruby is told it is not seen, and nothing checks again by itself', async () => {
    pay.paymentLinkStatus.mockResolvedValue(OPEN);
    const f = await liveCall();
    await tool(f, 'send_payment_link', ORDER);
    expect(await tool(f, 'check_payment')).toMatchObject({ payment: 'not seen yet' });
    await new Promise((r) => setTimeout(r, 50));
    expect(pay.paymentLinkStatus).toHaveBeenCalledTimes(1);
    expect(events()).not.toContain('ruby_payment_received');
    expect(paidNotes(f)).toBe(0);
  });

  it('the call ends with the link unpaid: one last check, and a payment found there is on the saved record', async () => {
    pay.paymentLinkStatus.mockResolvedValue(PAID);
    const f = await liveCall();
    await tool(f, 'send_payment_link', ORDER);
    await hangUp(f);
    expect(pay.paymentLinkStatus).toHaveBeenCalledTimes(1);
    const records = await savedRecords();
    expect(records.at(-1)?.payment).toMatchObject({ linkId: 'pl_1', status: 'paid', paidAt: PAID.paidAt });
    expect(events().filter((e) => e === 'ruby_payment_received')).toHaveLength(1);
  });

  it('a slow last check never holds up the save; paid then arrives as a second, later record', async () => {
    let answer: (v: unknown) => void = () => {};
    pay.paymentLinkStatus.mockImplementation(() => new Promise((r) => (answer = r)));
    const f = await liveCall();
    await tool(f, 'send_payment_link', ORDER);
    let done: Promise<unknown> = Promise.resolve();
    act(() => {
      done = Promise.resolve(f.cbs().onEnded?.({ turns: [], reason: 'user' } as never));
    });
    await waitFor(async () => expect(await savedRecords()).toHaveLength(1));
    expect((await savedRecords())[0].payment?.status).toBeUndefined();
    await act(async () => {
      answer(PAID);
      await done;
    });
    const [first, second] = await savedRecords();
    expect(second.payment).toMatchObject({ status: 'paid' });
    expect(Date.parse(second.ended_at) - Date.parse(first.ended_at)).toBeGreaterThanOrEqual(1000);
  });

  it('closing the window resets the screen but the last check still reaches the record', async () => {
    let answer: (v: unknown) => void = () => {};
    pay.paymentLinkStatus.mockImplementation(() => new Promise((r) => (answer = r)));
    const f = await liveCall();
    f.engine.end.mockImplementation(async () => {
      void f.cbs().onEnded?.({ turns: [], reason: 'user' } as never);
    });
    await tool(f, 'send_payment_link', ORDER);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(async () => expect(await savedRecords()).toHaveLength(1));
    await act(async () => {
      answer(PAID);
    });
    await waitFor(async () => expect((await savedRecords()).at(-1)?.payment).toMatchObject({ status: 'paid' }));
  });

  it('a failed last check saves the call exactly once, as it is', async () => {
    pay.paymentLinkStatus.mockRejectedValue(new Error('billing down'));
    const f = await liveCall();
    await tool(f, 'send_payment_link', ORDER);
    await hangUp(f);
    const records = await savedRecords();
    expect(records).toHaveLength(1);
    expect(records[0].payment).toMatchObject({ linkId: 'pl_1' });
    expect(records[0].payment?.status).toBeUndefined();
  });

  it('a full call records the funnel in order: started, connected, quotes, link, paid, uploads, team, ended', async () => {
    const f = fakes();
    renderCall(f);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    await waitFor(() => expect(f.engine.start).toHaveBeenCalled());
    await act(async () => {
      await f.opts().createSession({ sdp: 'offer', language: 'en' });
    });
    act(() => f.cbs().onState?.('live'));

    const order = { lines: [{ productId: 'ecommerce-2k', quantity: 5 }] };
    await act(async () => {
      await f.opts().runTool!('quote_shoot', order);
      await f.opts().runTool!('quote_shoot', order);
      await f.opts().runTool!('send_payment_link', { ...order, email: 'asha@brand.com' });
    });
    pay.paymentLinkStatus.mockResolvedValue(PAID);
    await act(async () => {
      await f.opts().runTool!('check_payment', {});
    });
    await waitFor(() => expect(events()).toContain('ruby_payment_received'));

    await act(async () => {
      await f.opts().runTool!('request_upload', { purpose: 'jewelry_photos' });
    });
    uploads.uploadClientFile.mockResolvedValueOnce({ id: 'f1' }).mockRejectedValueOnce(new Error('too big'));
    const input = await waitFor(() => {
      const el = document.querySelector('input[type="file"]');
      expect(el).not.toBeNull();
      return el as HTMLInputElement;
    });
    await act(async () => {
      fireEvent.change(input, {
        target: { files: [new File(['a'], 'ring.jpg', { type: 'image/jpeg' }), new File(['b'], 'big.jpg', { type: 'image/jpeg' })] },
      });
    });
    await waitFor(() => expect(events()).toContain('ruby_files_uploaded'));
    await act(async () => {
      await f.opts().runTool!('contact_team', {});
    });
    await act(async () => {
      await f.cbs().onEnded?.({ turns: [], reason: 'ruby_closed' } as never);
    });

    expect(events()).toEqual([
      'ruby_call_started',
      'ruby_call_connected',
      'ruby_quote_shown',
      'ruby_quote_shown',
      'ruby_payment_link_created',
      'ruby_payment_received',
      'ruby_files_uploaded',
      'ruby_team_contact_shown',
      'ruby_call_ended',
    ]);
    expect(propsOf('ruby_call_started')).toEqual({ language: 'en' });
    expect(propsOf('ruby_call_connected')).toMatchObject({ language: 'en' });
    expect(propsOf('ruby_quote_shown')).toEqual({
      approved: true,
      total_cents: 3400,
      image_count: 5,
      sizes: '2k',
      turnaround: 'standard',
      installments: 1,
      last_offer: false,
      quote_number: 1,
    });
    expect(rubyCalls().filter((c) => c[0] === 'ruby_quote_shown')[1][1]).toMatchObject({ quote_number: 2 });
    expect(propsOf('ruby_payment_link_created')).toEqual({ total_cents: 3400, first_payment_cents: 3400, installments: 1, simulated: false });
    expect(propsOf('ruby_payment_received')).toMatchObject({ amount_cents: 3400 });
    expect(propsOf('ruby_files_uploaded')).toEqual({ purpose: 'jewelry_photos', uploaded: 1, failed: 1 });
    expect(propsOf('ruby_call_ended')).toMatchObject({
      reason: 'ruby_closed',
      quotes_shown: 2,
      link_created: true,
      paid: true,
      files_uploaded: 1,
      error_code: null,
    });
    expect(typeof propsOf('ruby_call_ended').duration_s).toBe('number');

    // No personal data in any Ruby event: no email, name, payment link or call ids.
    const all = JSON.stringify(rubyCalls());
    for (const secret of ['asha@brand.com', 'Asha', 'https://pay/x', 'cs1', 'wf1']) expect(all).not.toContain(secret);
  });

  it('Ruby saying "it is on your screen" when nothing new was shown gets a note to correct herself; a real panel does not', async () => {
    const f = fakes();
    renderCall(f);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    await waitFor(() => expect(f.engine.start).toHaveBeenCalled());
    await act(async () => {
      await f.opts().createSession({ sdp: 'offer', language: 'en' });
    });
    act(() => f.cbs().onState?.('live'));
    const notes = () => f.engine.appendInstruction.mock.calls.filter((c) => c[0] === SCREEN_CLAIM_NOTE).length;

    // The call in question: "put it" -> "Done, it's on your screen." with nothing shown.
    act(() => f.cbs().onTranscript?.([{ role: 'client', text: 'Put it.' }, { role: 'ruby', text: "Done, it's on your screen." }] as never));
    await waitFor(() => expect(notes()).toBe(1), { timeout: 4000 });

    // A real quote on screen after the caller spoke: the claim is true, no note.
    act(() => f.cbs().onTranscript?.([{ role: 'client', text: 'Show me the price.' }] as never));
    await act(async () => {
      await f.opts().runTool!('quote_shoot', { lines: [{ productId: 'ecommerce-2k', quantity: 5 }] });
    });
    act(() =>
      f.cbs().onTranscript?.([{ role: 'client', text: 'Show me the price.' }, { role: 'ruby', text: "I've put your price on your screen." }] as never),
    );
    await new Promise((r) => setTimeout(r, 3000));
    expect(notes()).toBe(1);
  }, 10000);

  it('a typed brief is saved with the call and Ruby is told', async () => {
    const { saveCallRecord } = await import('@/lib/ruby-call/post-call-save');
    const f = fakes();
    renderCall(f);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    await waitFor(() => expect(f.engine.start).toHaveBeenCalled());
    await act(async () => {
      await f.opts().createSession({ sdp: 'offer', language: 'en' });
    });
    act(() => f.cbs().onState?.('live'));
    await act(async () => {
      await f.opts().runTool!('request_brief', {});
    });
    const box = await screen.findByLabelText(/Or just tell Ruby/);
    fireEvent.change(box, { target: { value: 'Black models, tight crops' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(f.engine.appendInstruction).toHaveBeenCalledWith(expect.stringContaining('Black models, tight crops'));
    await act(async () => {
      await f.cbs().onEnded?.({ turns: [], reason: 'ruby_closed' } as never);
    });
    const saved = JSON.stringify(vi.mocked(saveCallRecord).mock.calls.at(-1));
    expect(saved).toContain('Black models, tight crops');
  });

  it('a call that fails before connecting records the failure and the end, never "connected"', async () => {
    const f = fakes();
    renderCall(f);
    fireEvent.click(screen.getByRole('button', { name: 'Start call' }));
    await waitFor(() => expect(f.engine.start).toHaveBeenCalled());
    await act(async () => {
      f.cbs().onError?.('mic_denied');
      await f.cbs().onEnded?.({ turns: [], reason: 'error' } as never);
    });
    expect(events()).toEqual(['ruby_call_started', 'ruby_call_failed', 'ruby_call_ended']);
    expect(propsOf('ruby_call_failed')).toEqual({ error_code: 'mic_denied', stage: 'connecting' });
    expect(propsOf('ruby_call_ended')).toMatchObject({
      reason: 'error',
      quotes_shown: 0,
      link_created: false,
      paid: false,
      error_code: 'mic_denied',
    });
  });
});
