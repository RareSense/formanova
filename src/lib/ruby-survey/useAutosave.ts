/**
 * Autosave for the survey editor: a short pause after the last edit saves the whole campaign (the same save call
 * as before). Nothing is sent while the campaign still has a problem; the state says why. No polling: one save per
 * pause, and one more if edits came in while a save was running.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { campaignProblems, type SurveyCampaign } from '@/lib/ruby-survey/campaign';

export type SaveState = 'saved' | 'saving' | 'blocked' | 'error';
export const AUTOSAVE_MS = 800;

export function useAutosave(draft: SurveyCampaign | null, dirty: boolean, save: (c: SurveyCampaign) => Promise<void>, delay = AUTOSAVE_MS) {
  const [state, setState] = useState<SaveState>('saved');
  const [tick, setTick] = useState(0);
  const latest = useRef(draft);
  const pending = useRef(dirty);
  const busy = useRef(false);
  latest.current = draft;
  pending.current = dirty;

  const run = useCallback(async () => {
    const c = latest.current;
    if (!c || !pending.current || busy.current) return;
    if (campaignProblems(c).length) { setState('blocked'); return; }
    busy.current = true;
    setState('saving');
    try {
      await save(c);
      setState('saved');
    } catch {
      setState('error');
    } finally {
      busy.current = false;
      setTick((t) => t + 1); // edits made during the save get their own save
    }
  }, [save]);

  const problems = draft ? campaignProblems(draft) : [];
  const blocked = problems.length > 0;
  useEffect(() => {
    if (!draft || !dirty) return;
    if (blocked) { setState('blocked'); return; }
    setState('saving');
    const t = setTimeout(() => void run(), delay);
    return () => clearTimeout(t);
  }, [draft, dirty, blocked, run, delay, tick]);

  // Leaving the page (or the survey) saves what is waiting.
  useEffect(() => () => { void run(); }, [run]);

  return { state: dirty ? state : (state === 'error' ? 'error' : 'saved') as SaveState, problems, flush: run };
}
