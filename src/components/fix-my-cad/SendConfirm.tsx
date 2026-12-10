/**
 * "Submit my changes" with sending switched on: the live price first, then one
 * press that checks credits, saves the pictures and starts the improve with the
 * notes. Only a started improve counts as sent. Whatever goes wrong, the draft
 * stays saved and the message says whether anything was charged.
 */
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useCreditPreflight } from '@/hooks/use-credit-preflight';
import { startImproveFromVersion, type CadImproveError, type CadImproveStarted } from '@/lib/cad-versions-api';
import { reference } from '@/lib/fix-my-cad/draft-api';
import { buildFixRequest, sendLimitReason } from '@/lib/fix-my-cad/send-request';
import type { FixDraft } from '@/lib/fix-my-cad/storage';
import { FixSheet } from './FixSheet';

/** What the page knows about sending this version. Absent on the screen = sending is off. */
export interface FixSend {
  /** The improve workflow the server will run, for the shared credit check. */
  workflow: string;
  /** The live price; null when it could not be read. Never a remembered number. */
  priceCredits: number | null;
  creditsAvailable: number | null;
  improvable: boolean;
  /** Why not, in the user's words, when `improvable` is false. */
  unavailableReason: string | null;
  /** The improve was started: track it, refresh the balance. */
  onStarted: (started: CadImproveStarted) => void;
}

const SAVED = 'Your changes are saved here.';
const NOT_CHARGED = 'Nothing was charged.';
const FAILURES: Record<string, string> = {
  already_running: `This design is already being improved. ${NOT_CHARGED} ${SAVED}`,
  not_improvable: `This version cannot be improved. ${NOT_CHARGED} ${SAVED}`,
  improve_unavailable: `This version cannot be improved. ${NOT_CHARGED} ${SAVED}`,
  version_not_found: `This version is no longer available. ${NOT_CHARGED} ${SAVED}`,
  notes_unavailable: `Your changes cannot be sent for this design yet. ${NOT_CHARGED} ${SAVED}`,
  notes_invalid: `Your changes could not be accepted as written. ${NOT_CHARGED} ${SAVED}`,
  insufficient_credits: `Not enough credits for this. ${NOT_CHARGED} ${SAVED}`,
};
const GENERIC = `Your changes could not be sent. ${NOT_CHARGED} ${SAVED} Please try again.`;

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
  const { checkCredits } = useCreditPreflight();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pressed = useRef(false);
  const count = draft.changes.length;
  const price = send.priceCredits;
  const short = price !== null && send.creditsAvailable !== null && send.creditsAvailable < price;

  if (sent) {
    return (
      <FixSheet title="Submit my changes" onClose={onFinish}>
        <p className="text-base font-semibold">Submitted. Your improved CAD is in the queue.</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {price !== null ? `${price} credits were charged for this improvement. ` : ''}
          Close to see its progress on your CAD page.
        </p>
        <Button type="button" className="mt-4 h-11 w-full px-4" onClick={onFinish}>Close</Button>
      </FixSheet>
    );
  }

  const blocked = !send.improvable
    ? send.unavailableReason ?? 'This version cannot be improved.'
    : sendLimitReason(draft, originalWords)
      ?? (price === null ? 'The price could not be loaded, so nothing can be sent now. Try again in a moment.' : null);

  const start = async () => {
    if (pressed.current) return;
    pressed.current = true;
    setBusy(true);
    setProblem(null);
    try {
      if (!(await checkCredits(send.workflow, 1))) {
        setProblem(`Not enough credits for this. ${NOT_CHARGED} ${SAVED}`);
        return;
      }
      let notes;
      try {
        notes = await buildFixRequest(draft, reference, sessionId(), originalWords);
      } catch {
        setProblem(`Your pictures could not be saved, so nothing was sent. ${NOT_CHARGED} ${SAVED} Please try again.`);
        return;
      }
      let started: CadImproveStarted;
      try {
        started = await startImproveFromVersion(assetId, notes);
      } catch (error) {
        setProblem(FAILURES[(error as CadImproveError).failure] ?? GENERIC);
        return;
      }
      onSent();
      send.onStarted(started);
    } finally {
      pressed.current = false;
      setBusy(false);
    }
  };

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
            <Button type="button" className="h-11 w-full rounded-none px-4 sm:w-auto sm:flex-1" onClick={() => void checkCredits(send.workflow, 1)}>Get credits</Button>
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
            <Button type="button" className="h-11 w-full rounded-none px-4 sm:w-auto sm:flex-1" disabled={busy} onClick={() => void start()}>
              {busy ? 'Submitting...' : 'Yes, submit'}
            </Button>
            <Button type="button" variant="outline" className="h-11 w-full rounded-none px-4 sm:w-auto sm:flex-1" disabled={busy} onClick={onClose}>Not now</Button>
          </div>
        </>
      )}
    </FixSheet>
  );
}
