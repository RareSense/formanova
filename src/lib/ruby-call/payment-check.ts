/**
 * When a Ruby call checks its payment link (owner, 2026-12-07: only on demand, never on a timer):
 * the caller asks, the caller comes back to this tab after opening the link, or the call ends with a link
 * made on it still unpaid. One instance per call.
 */
import type { LinkStatus } from './payment-link';

export type PaymentState = 'paid' | 'not_seen' | 'invalid' | 'unknown';
export interface PaymentResult {
  state: PaymentState;
  paidAt: string | null;
}

/** How long Ruby waits for an answer before she says she cannot check. */
export const ASK_TIMEOUT_MS = 15_000;
/** A check with no answer by then is given up, so it never blocks the next one. */
export const CHECK_TIMEOUT_MS = 35_000;

const DEAD = new Set(['expired', 'cancelled', 'refunded']);
const UNKNOWN: PaymentResult = { state: 'unknown', paidAt: null };

interface Link {
  linkId: string;
  madeThisCall: boolean;
  onPaid: (paidAt: string | null) => void;
  /** Paid or no longer usable: never checked again. */
  settled: PaymentResult | null;
  running: Promise<PaymentResult> | null;
  /** Whether a paid result still has to be told to Ruby (false when her own question gets the answer). */
  tell: boolean;
  /** The caller opened or copied this link, and then left the tab. */
  opened: boolean;
  away: boolean;
}

function within(work: Promise<PaymentResult>, ms: number, late: () => void = () => {}): Promise<PaymentResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<PaymentResult>((resolve) => {
    timer = setTimeout(() => {
      late();
      resolve(UNKNOWN);
    }, ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export class PaymentChecks {
  private link: Link | null = null;

  constructor(
    private opts: {
      query: (linkId: string) => Promise<LinkStatus>;
      /** Once per link found paid, before the link's own callback; tellRuby = she has not heard it from a tool. */
      announce: (paidAt: string | null, tellRuby: boolean) => void;
    },
  ) {}

  /** A real link made on this call. The same link again keeps what is already known about it. */
  watch(linkId: string, onPaid: (paidAt: string | null) => void) {
    if (this.link?.linkId === linkId) {
      this.link.onPaid = onPaid;
      this.link.madeThisCall = true;
      if (this.link.settled?.state === 'paid') onPaid(this.link.settled.paidAt);
      return;
    }
    this.link = this.fresh(linkId, true, onPaid);
  }

  /** The unpaid link from the last call: checked only if the caller asks. */
  restore(linkId: string, onPaid: (paidAt: string | null) => void) {
    if (!this.link) this.link = this.fresh(linkId, false, onPaid);
  }

  private fresh(linkId: string, madeThisCall: boolean, onPaid: Link['onPaid']): Link {
    return { linkId, madeThisCall, onPaid, settled: null, running: null, tell: true, opened: false, away: false };
  }

  /** One check now; a check already running is shared. */
  private check(link: Link): Promise<PaymentResult> {
    if (link.settled) return Promise.resolve(link.settled);
    if (link.running) return link.running;
    link.tell = true;
    const query = async (): Promise<PaymentResult> => {
      const { status, paidAt } = await this.opts.query(link.linkId);
      if (status === 'paid') return { state: 'paid', paidAt };
      if (status === 'simulated') return UNKNOWN;
      return { state: DEAD.has(status) ? 'invalid' : 'not_seen', paidAt: null };
    };
    link.running = within(
      query().catch(() => UNKNOWN),
      CHECK_TIMEOUT_MS,
    ).then((result) => {
      link.running = null;
      if (result.state === 'paid' || result.state === 'invalid') link.settled = result;
      // A replaced link, or a screen that was reset, is left alone.
      if (result.state === 'paid' && this.link === link) {
        try {
          this.opts.announce(result.paidAt, link.tell);
          link.onPaid(result.paidAt);
        } catch {
          /* showing it must never lose the result: the call record still needs it */
        }
      }
      return result;
    });
    return link.running;
  }

  /** The caller asked. Null when there is no link to check. */
  ask(): Promise<PaymentResult | null> {
    const link = this.link;
    if (!link) return Promise.resolve(null);
    const result = this.check(link);
    link.tell = false;
    return within(result, ASK_TIMEOUT_MS, () => {
      link.tell = true;
    });
  }

  /** Billing said the open link is already paid: check it so the screen and the record show it. */
  recheck() {
    if (this.link) void this.check(this.link);
  }

  linkOpened() {
    if (!this.link?.madeThisCall) return;
    this.link.opened = true;
    this.link.away = false;
  }

  pageLeft() {
    if (this.link?.opened) this.link.away = true;
  }

  pageBack() {
    const link = this.link;
    if (!link?.opened || !link.away) return;
    link.opened = false;
    link.away = false;
    void this.check(link);
  }

  /** The call is ending: the last check of a link made on it that is not known paid or dead. */
  finalCheck(): { linkId: string; result: Promise<PaymentResult> } | null {
    const link = this.link;
    if (!link?.madeThisCall || link.settled) return null;
    return { linkId: link.linkId, result: this.check(link) };
  }

  /** The call window was reset: late answers must not touch the next call. */
  stop() {
    this.link = null;
  }
}

/**
 * The saved call record marked paid, or null when it holds another link or is already paid. It ends one second
 * later than the copy already sent: billing keeps the record with the later ended_at (to the second).
 */
export function paidRecord(
  payload: Record<string, unknown>,
  linkId: string,
  paidAt: string | null,
): Record<string, unknown> | null {
  const payment = payload.payment as { linkId?: string | null; status?: string } | undefined;
  if (!payment || payment.linkId !== linkId || payment.status === 'paid') return null;
  const ended = Date.parse(String(payload.ended_at ?? ''));
  return {
    ...payload,
    ...(Number.isNaN(ended) ? {} : { ended_at: new Date(ended + 1000).toISOString() }),
    payment: { ...payment, status: 'paid', paidAt },
  };
}
