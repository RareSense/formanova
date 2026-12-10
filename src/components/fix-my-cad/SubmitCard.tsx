/**
 * The submit step of Revise My CAD (owner 2026-12-11). It lives only in Ruby's
 * chat, as a card in the conversation: their changes count, the cost (the live
 * price, never typed in) and "Yes, submit" / "Not now". Nothing is charged
 * without the tap. Ending the call with unsent changes shows the same choice as a
 * small centred popup, styled like the Revise popup: "Revise" / "No thanks".
 * Both go through the one submit path (useFixSubmit).
 */
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { SUBMIT_WORDS, changesLabel, type FixSubmit } from './useFixSubmit';

/** "2 changes · 140 credits"; the cost only when the live price is known. */
// Owner 2026-12-11: one price for this round of revision, not a count of changes.
const costLine = (_count: number, price: number | null) => (price === null ? 'This revision' : `This revision · ${price} credits`);

const BUBBLE = 'border border-border bg-muted px-3 py-2 text-base leading-snug text-foreground';
const PAIR = 'h-11 w-full whitespace-normal rounded-none px-4';

/** The card in the chat thread. `price` is the live price, or null when it is not known. */
export function SubmitCard({ submit, price, onNotNow }: { submit: FixSubmit; price: number | null; onNotNow: () => void }) {
  const { state, count, busy, problem } = submit;
  if (state.kind === 'sent') {
    return <p role="status" data-testid="submit-card" className={cn(BUBBLE, 'max-w-[85%] self-start font-semibold')}>{SUBMIT_WORDS.done}</p>;
  }
  return (
    <section aria-label="Submit your changes" data-testid="submit-card" className={cn(BUBBLE, 'flex w-full max-w-[85%] flex-col gap-2 self-start')}>
      <p className="font-semibold">Submit your changes?</p>
      <p>{costLine(count, state.kind === 'ready' || state.kind === 'short' ? state.price : price)}</p>
      {state.kind === 'off' && <p className="text-sm text-muted-foreground">{SUBMIT_WORDS.off} {SUBMIT_WORDS.saved} {SUBMIT_WORDS.notCharged}</p>}
      {state.kind === 'blocked' && <p className="text-sm text-muted-foreground">{state.reason} {SUBMIT_WORDS.saved}</p>}
      {state.kind === 'short' && <p className="text-sm text-muted-foreground">{SUBMIT_WORDS.short} You have {state.have}. {SUBMIT_WORDS.saved}</p>}
      {state.kind === 'ready' && <p className="text-sm text-muted-foreground">Nothing is charged until you tap Yes, submit.</p>}
      {problem && <p role="alert" className="text-sm">{problem}</p>}
      {state.kind === 'ready' || state.kind === 'short' ? (
        <div className="grid grid-cols-2 gap-2">
          {state.kind === 'ready' ? (
            <Button type="button" className={PAIR} disabled={busy} onClick={() => void submit.submit()}>
              {busy ? 'Submitting...' : 'Yes, submit'}
            </Button>
          ) : (
            <Button type="button" className={PAIR} onClick={submit.getCredits}>Get credits</Button>
          )}
          <Button type="button" variant="outline" className={PAIR} disabled={busy} onClick={onNotNow}>Not now</Button>
        </div>
      ) : (
        <Button type="button" variant="outline" className={PAIR} onClick={onNotNow}>OK</Button>
      )}
    </section>
  );
}

/**
 * Ending the call (End, X or her goodbye) with unsent changes. "Revise" submits
 * through the same path as the card; "No thanks" (and X, Escape, tap outside)
 * closes and the changes stay as a Draft.
 */
export function EndSubmitPopup({ submit, price, onNoThanks, onDone }: {
  submit: FixSubmit;
  price: number | null;
  /** Closes without submitting: the changes stay as a Draft. */
  onNoThanks: () => void;
  /** Closes after a submit. */
  onDone: () => void;
}) {
  const { state, count, busy, problem } = submit;
  const sent = state.kind === 'sent';
  const close = sent ? onDone : onNoThanks;
  const shownPrice = state.kind === 'ready' || state.kind === 'short' ? state.price : price;
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
      <DialogContent
        aria-describedby={undefined}
        data-testid="end-submit-popup"
        overlayClassName="z-[110]"
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="z-[120] w-full max-w-[480px] border-2 border-[hsl(var(--formanova-hero-accent))] px-8 pb-8 pt-10 text-center shadow-none max-sm:bottom-0 max-sm:top-auto max-sm:translate-y-0 max-sm:border-x-0 max-sm:border-b-0 sm:w-[calc(100%-2rem)] sm:rounded-none"
      >
        <DialogTitle asChild>
          <h2 className="sr-only">Submit your changes</h2>
        </DialogTitle>
        {/* One short line, like the Revise popup's. */}
        <p className="text-xl font-medium leading-snug text-foreground">{sent ? SUBMIT_WORDS.done : 'Submit your changes?'}</p>
        {!sent && <p className="text-base text-foreground">{costLine(count, shownPrice)}</p>}
        {state.kind === 'off' && <p className="text-sm text-muted-foreground">{SUBMIT_WORDS.off} {SUBMIT_WORDS.saved}</p>}
        {state.kind === 'blocked' && <p className="text-sm text-muted-foreground">{state.reason} {SUBMIT_WORDS.saved}</p>}
        {state.kind === 'short' && <p className="text-sm text-muted-foreground">{SUBMIT_WORDS.short} You have {state.have}.</p>}
        {problem && <p role="alert" className="text-sm">{problem}</p>}
        {state.kind === 'ready' || state.kind === 'short' ? (
          <div className="mt-2 grid grid-cols-2 gap-3">
            {state.kind === 'ready' ? (
              <Button type="button" size="lg" className="h-14 w-full rounded-none px-4 text-lg" disabled={busy} onClick={() => void submit.submit()}>
                {busy ? 'Submitting...' : 'Revise'}
              </Button>
            ) : (
              <Button type="button" size="lg" className="h-14 w-full rounded-none px-4 text-lg" onClick={submit.getCredits}>Get credits</Button>
            )}
            <Button type="button" size="lg" variant="outline" className="h-14 w-full rounded-none px-4 text-lg" disabled={busy} onClick={onNoThanks}>
              No thanks
            </Button>
          </div>
        ) : (
          <Button type="button" size="lg" className="mt-2 h-14 w-full rounded-none px-4 text-lg" onClick={close}>{sent ? 'Done' : 'OK'}</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
