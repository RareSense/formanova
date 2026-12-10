/**
 * "Submit my changes" with sending switched on: the live price first, then one
 * press that checks credits, saves the pictures and starts the improve with the
 * notes. Only a started improve counts as sent. Whatever goes wrong, the draft
 * stays saved and the message says whether anything was charged.
 */
import { Button } from '@/components/ui/button';
import type { FixDraft } from '@/lib/fix-my-cad/storage';
import { FixSheet } from './FixSheet';
import { SUBMIT_WORDS, useFixSubmit, type FixSend } from './useFixSubmit';

export type { FixSend };

const SAVED = 'Your changes are saved here.';

export function SendConfirm({ assetId, draft, originalWords = '', send, sent, sessionId, onSent, onClose, onFinish }: {
  /** The version being improved: the one this screen is open on. */
  assetId: string;
  draft: FixDraft;
  /** Their words as first written: an edited piece or dimensions are added under them. */
  originalWords?: string;
  send: FixSend;
  sent: boolean;
  /** The id of the Ruby conversation so far, when there was one. */
  sessionId: () => string | undefined;
  onSent: () => void;
  onClose: () => void;
  /** Leaves the Improve My CAD screen. */
  onFinish: () => void;
}) {
  const submit = useFixSubmit({ assetId, draft, originalWords, send, sent, sessionId, onSent });
  const { state, busy, problem } = submit;
  const count = draft.changes.length;
  const price = send.priceCredits;

  if (sent) {
    return (
      <FixSheet title="Submit my changes" onClose={onFinish}>
        <p className="text-base font-semibold">{SUBMIT_WORDS.done}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {price !== null ? `${price} credits were charged. ` : ''}
          Close to see its progress on your CAD page.
        </p>
        <Button type="button" className="mt-4 h-11 w-full px-4" onClick={onFinish}>Close</Button>
      </FixSheet>
    );
  }

  const blocked = state.kind === 'blocked' ? state.reason : null;
  const short = state.kind === 'short';

  return (
    <FixSheet title="Submit my changes" onClose={onClose}>
      {blocked ? (
        <>
          <p className="text-base font-semibold">Your changes cannot be sent now.</p>
          <p className="mt-2 text-sm text-muted-foreground">{blocked} Nothing was sent and nothing was charged. {SAVED}</p>
          <Button type="button" className="mt-4 h-11 w-full px-4" onClick={onClose}>OK</Button>
        </>
      ) : short ? (
        <>
          <p className="text-base font-semibold">Not enough credits.</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Sending {count === 1 ? '1 change' : `${count} changes`} costs {price} credits and you have {send.creditsAvailable}.
            {' '}Nothing was sent and nothing was charged. {SAVED}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button type="button" className="h-11 w-full rounded-none px-4 sm:w-auto sm:flex-1" onClick={submit.getCredits}>Get credits</Button>
            <Button type="button" variant="outline" className="h-11 w-full rounded-none px-4 sm:w-auto sm:flex-1" onClick={onClose}>Not now</Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-base font-semibold">
            Submit {count === 1 ? '1 change' : `${count} changes`} to improve your CAD for {price} credits?
          </p>
          <ol aria-label="Your changes" className="mt-3 flex max-h-40 list-decimal flex-col gap-1 overflow-y-auto border border-border py-2 pl-8 pr-3 text-sm">
            {draft.changes.map((change) => <li key={change.id} className="break-words">{change.text}</li>)}
            {(draft.removedPhotos ?? []).map((n) => <li key={`removed-${n}`}>Removed photo {n + 1}</li>)}
          </ol>
          <p className="mt-2 text-sm text-muted-foreground">
            You have {send.creditsAvailable ?? 'an unknown number of'} credits. Nothing is charged until you press Yes, submit.
          </p>
          {problem && <p role="alert" className="mt-3 border border-border p-3 text-sm">{problem}</p>}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button type="button" className="h-11 w-full rounded-none px-4 sm:w-auto sm:flex-1" disabled={busy} onClick={() => void submit.submit()}>
              {busy ? 'Submitting...' : 'Yes, submit'}
            </Button>
            <Button type="button" variant="outline" className="h-11 w-full rounded-none px-4 sm:w-auto sm:flex-1" disabled={busy} onClick={onClose}>Not now</Button>
          </div>
        </>
      )}
    </FixSheet>
  );
}
