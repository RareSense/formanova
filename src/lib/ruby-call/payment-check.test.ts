import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { ASK_TIMEOUT_MS, CHECK_TIMEOUT_MS, PaymentChecks, paidRecord } from './payment-check';

const open = { status: 'open', paidAt: null };
const paid = { status: 'paid', paidAt: 't' };

function make(query = vi.fn().mockResolvedValue(open)) {
  const onPaid = vi.fn();
  const announce = vi.fn();
  const checks = new PaymentChecks({ query, announce });
  return { query, onPaid, announce, checks };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('no polling', () => {
  it('watching or restoring a link checks nothing, however long the call lasts', async () => {
    const a = make();
    a.checks.watch('pl_1', a.onPaid);
    const b = make();
    b.checks.restore('pl_old', b.onPaid);
    await vi.advanceTimersByTimeAsync(45 * 60_000);
    expect(a.query).not.toHaveBeenCalled();
    expect(b.query).not.toHaveBeenCalled();
  });

  it('with no link there is nothing to ask about, to re-check or to finish with', async () => {
    const { query, checks } = make();
    expect(await checks.ask()).toBeNull();
    checks.recheck();
    checks.linkOpened();
    checks.pageLeft();
    checks.pageBack();
    expect(checks.finalCheck()).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });
});

describe('when the caller asks', () => {
  it('maps what billing says to paid, not seen, no longer valid and could not check', async () => {
    const cases: [() => Promise<unknown>, string][] = [
      [async () => paid, 'paid'],
      [async () => open, 'not_seen'],
      [async () => ({ status: 'expired', paidAt: null }), 'invalid'],
      [async () => ({ status: 'cancelled', paidAt: null }), 'invalid'],
      [async () => ({ status: 'refunded', paidAt: null }), 'invalid'],
      [async () => ({ status: 'simulated', paidAt: null }), 'unknown'],
      [async () => Promise.reject(new Error('blip')), 'unknown'],
    ];
    for (const [answer, state] of cases) {
      const { checks, onPaid } = make(vi.fn(answer) as never);
      checks.watch('pl_1', onPaid);
      expect((await checks.ask())?.state).toBe(state);
      expect(onPaid).toHaveBeenCalledTimes(state === 'paid' ? 1 : 0);
    }
  });

  it('one check each time they ask; paid is acted on once, and Ruby hears it from the answer, not a second note', async () => {
    const { query, checks, onPaid, announce } = make(vi.fn().mockResolvedValueOnce(open).mockResolvedValue(paid));
    checks.watch('pl_1', onPaid);
    expect((await checks.ask())?.state).toBe('not_seen');
    expect((await checks.ask())?.state).toBe('paid');
    expect((await checks.ask())?.state).toBe('paid');
    expect(query).toHaveBeenCalledTimes(2);
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(onPaid).toHaveBeenCalledWith('t');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('t', false); // no extra note to Ruby
  });

  it('a dead link is never checked again', async () => {
    const { query, checks, onPaid } = make(vi.fn().mockResolvedValue({ status: 'expired', paidAt: null }));
    checks.watch('pl_1', onPaid);
    await checks.ask();
    await checks.ask();
    checks.linkOpened();
    checks.pageLeft();
    checks.pageBack();
    await checks.finalCheck()?.result;
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('a slow answer is "could not check" in time; if it then comes back paid, Ruby gets a note', async () => {
    let answer: (v: unknown) => void = () => {};
    const { checks, onPaid, announce } = make(vi.fn(() => new Promise((r) => (answer = r))) as never);
    checks.watch('pl_1', onPaid);
    const asked = checks.ask();
    await vi.advanceTimersByTimeAsync(ASK_TIMEOUT_MS);
    expect((await asked)?.state).toBe('unknown');
    answer(paid);
    await vi.advanceTimersByTimeAsync(0);
    expect(announce).toHaveBeenCalledWith('t', true);
  });

  it('a check that never answers does not block the next one', async () => {
    const { query, checks, onPaid } = make(vi.fn().mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue(paid));
    checks.watch('pl_1', onPaid);
    void checks.ask();
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS);
    expect((await checks.ask())?.state).toBe('paid');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('an unpaid link from the last call is checked only when asked', async () => {
    const { query, checks, onPaid, announce } = make(vi.fn().mockResolvedValue(paid));
    checks.restore('pl_old', onPaid);
    checks.linkOpened();
    checks.pageLeft();
    checks.pageBack();
    expect(checks.finalCheck()).toBeNull();
    expect(query).not.toHaveBeenCalled();
    expect((await checks.ask())?.state).toBe('paid');
    expect(query).toHaveBeenCalledWith('pl_old');
    expect(announce).toHaveBeenCalled();
  });

  it('an old link never takes the place of one made on this call', async () => {
    const { query, checks, onPaid } = make();
    checks.watch('pl_new', onPaid);
    checks.restore('pl_old', onPaid);
    await checks.ask();
    expect(query).toHaveBeenCalledWith('pl_new');
  });
});

describe('coming back to the tab', () => {
  it('checks once after they opened the link and left, not again on later tab switches', async () => {
    const { query, checks, onPaid } = make();
    checks.watch('pl_1', onPaid);
    checks.pageLeft();
    checks.pageBack(); // never opened the link
    expect(query).not.toHaveBeenCalled();
    checks.linkOpened();
    checks.pageBack(); // never left
    expect(query).not.toHaveBeenCalled();
    for (let i = 0; i < 5; i++) {
      checks.pageLeft();
      checks.pageBack();
      checks.pageBack();
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(query).toHaveBeenCalledTimes(1);
    checks.linkOpened();
    checks.pageLeft();
    checks.pageBack();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('found paid on return: acted on and Ruby gets a note', async () => {
    const { checks, onPaid, announce } = make(vi.fn().mockResolvedValue(paid));
    checks.watch('pl_1', onPaid);
    checks.linkOpened();
    checks.pageLeft();
    checks.pageBack();
    await vi.advanceTimersByTimeAsync(0);
    expect(onPaid).toHaveBeenCalledWith('t');
    expect(announce).toHaveBeenCalledWith('t', true);
  });

  it('asking while that check runs shares it', async () => {
    const { query, checks, onPaid, announce } = make(vi.fn().mockResolvedValue(paid));
    checks.watch('pl_1', onPaid);
    checks.linkOpened();
    checks.pageLeft();
    checks.pageBack();
    expect((await checks.ask())?.state).toBe('paid');
    expect(query).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('t', false);
  });
});

describe('changed orders, resends and the end of the call', () => {
  it('a new link replaces the old one, and a late answer about the old one is ignored', async () => {
    let answer: (v: unknown) => void = () => {};
    const { checks, announce } = make(vi.fn(() => new Promise((r) => (answer = r))) as never);
    const first = vi.fn();
    checks.watch('pl_1', first);
    void checks.ask();
    checks.watch('pl_2', vi.fn());
    answer(paid);
    await vi.advanceTimersByTimeAsync(0);
    expect(first).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  it('the same link shown again after it was paid shows paid again without a new check', async () => {
    const { query, checks, announce } = make(vi.fn().mockResolvedValue(paid));
    checks.watch('pl_1', vi.fn());
    await checks.ask();
    const again = vi.fn();
    checks.watch('pl_1', again);
    expect(again).toHaveBeenCalledWith('t');
    expect(query).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('the final check covers a link made on this call, and still answers after the screen is reset', async () => {
    const { query, checks, onPaid } = make(vi.fn().mockResolvedValue(paid));
    checks.watch('pl_1', onPaid);
    const last = checks.finalCheck();
    checks.stop();
    expect(last?.linkId).toBe('pl_1');
    expect((await last?.result)?.state).toBe('paid');
    expect(onPaid).not.toHaveBeenCalled(); // a reset screen is never touched
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('a link already found paid needs no final check', async () => {
    const { checks, onPaid } = make(vi.fn().mockResolvedValue(paid));
    checks.watch('pl_1', onPaid);
    await checks.ask();
    expect(checks.finalCheck()).toBeNull();
  });
});

describe('paidRecord', () => {
  const payload = { call_session_id: 'c1', ended_at: '2026-12-07T10:00:00.500Z', payment: { linkId: 'pl_1', url: 'u' } };

  it('marks the saved link paid and ends a second later, so billing keeps this copy', () => {
    expect(paidRecord(payload, 'pl_1', 't')).toEqual({
      ...payload,
      ended_at: '2026-12-07T10:00:01.500Z',
      payment: { linkId: 'pl_1', url: 'u', status: 'paid', paidAt: 't' },
    });
  });

  it('is null when the record holds another link or is already paid', () => {
    expect(paidRecord(payload, 'pl_2', 't')).toBeNull();
    expect(paidRecord({ ...payload, payment: { linkId: 'pl_1', status: 'paid' } }, 'pl_1', 't')).toBeNull();
    expect(paidRecord({ call_session_id: 'c1' }, 'pl_1', 't')).toBeNull();
  });
});
