/**
 * The one submit path of Revise My CAD (owner 2026-12-11): the chat card and the
 * end-of-call popup both use it, so there is one press guard, one credit check
 * and one charge. Nothing is charged without the tap. The cost is always the live
 * price the page read; it is never typed in. Whatever goes wrong, the draft stays
 * saved and the words say nothing was charged.
 */
import { useRef, useState } from 'react';
import { useCreditPreflight } from '@/hooks/use-credit-preflight';
import { startImproveFromVersion, type CadImproveError, type CadImproveStarted } from '@/lib/cad-versions-api';
import { sendLimitReason } from '@/lib/fix-my-cad/send-request';
import type { FixDraft } from '@/lib/fix-my-cad/storage';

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

export const SUBMIT_WORDS = {
  done: 'Submitted. Your CAD is in the queue.',
  off: 'Submitting is not open yet.',
  saved: 'Your changes are saved.',
  notCharged: 'Nothing was charged.',
  short: 'Not enough credits.',
  noPrice: 'The price could not be loaded. Try again in a moment.',
} as const;

const AGAIN = `${SUBMIT_WORDS.notCharged} ${SUBMIT_WORDS.saved}`;
const FAILURES: Record<string, string> = {
  already_running: `This design is already being improved. ${AGAIN}`,
  not_improvable: `This version cannot be improved. ${AGAIN}`,
  improve_unavailable: `This version cannot be improved. ${AGAIN}`,
  version_not_found: `This version is no longer available. ${AGAIN}`,
  notes_unavailable: `Your changes cannot be sent for this design yet. ${AGAIN}`,
  notes_invalid: `Your changes could not be accepted as written. ${AGAIN}`,
  insufficient_credits: `${SUBMIT_WORDS.short} ${AGAIN}`,
};
const GENERIC = `Your changes could not be sent. ${AGAIN} Please try again.`;

/** What the card and the popup show. */
export type SubmitState =
  | { kind: 'off' }
  | { kind: 'sent' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'short'; price: number; have: number }
  | { kind: 'ready'; price: number };

/** "1 change" / "3 changes". */
export const changesLabel = (n: number) => (n === 1 ? '1 change' : `${n} changes`);

export function useFixSubmit({ assetId, draft, originalWords = '', send, sent, sessionId, onSent }: {
  assetId: string;
  draft: FixDraft;
  originalWords?: string;
  send?: FixSend;
  sent: boolean;
  sessionId: () => string | undefined;
  /** The improve started: its run and the draft that was submitted (the call record keeps both). */
  onSent: (started: CadImproveStarted, submitted: FixDraft) => void;
}) {
  const { checkCredits } = useCreditPreflight();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pressed = useRef(false);
  const count = draft.changes.length;
  const price = send?.priceCredits ?? null;

  let state: SubmitState;
  if (sent) state = { kind: 'sent' };
  else if (!send) state = { kind: 'off' };
  else {
    const reason = !send.improvable
      ? send.unavailableReason ?? 'This version cannot be improved.'
      : sendLimitReason(draft, originalWords) ?? (price === null ? SUBMIT_WORDS.noPrice : null);
    if (reason) state = { kind: 'blocked', reason };
    else if (send.creditsAvailable !== null && send.creditsAvailable < price) state = { kind: 'short', price, have: send.creditsAvailable };
    else state = { kind: 'ready', price };
  }

  /** The tap on "Yes, submit" (card) or "Revise" (popup). Only a started improve counts as sent. */
  const submit = async () => {
    if (!send || state.kind !== 'ready' || pressed.current) return;
    pressed.current = true;
    setBusy(true);
    setProblem(null);
    try {
      if (!(await checkCredits(send.workflow, 1))) {
        setProblem(`${SUBMIT_WORDS.short} ${AGAIN}`);
        return;
      }
      // Owner 2026-12-11: Submit starts the same improve as the old Improve button, with no notes,
      // so it needs no backend change. Their changes stay in the saved call and draft for the team.
      let started: CadImproveStarted;
      try {
        started = await startImproveFromVersion(assetId);
      } catch (error) {
        setProblem(FAILURES[(error as CadImproveError).failure] ?? GENERIC);
        return;
      }
      onSent(started, draft);
      send.onStarted(started);
    } finally {
      pressed.current = false;
      setBusy(false);
    }
  };

  /** Opens the shared buy-credits step; charges nothing. */
  const getCredits = () => { if (send) void checkCredits(send.workflow, 1); };

  return { state, count, busy, problem, submit, getCredits, clearProblem: () => setProblem(null) };
}

export type FixSubmit = ReturnType<typeof useFixSubmit>;
