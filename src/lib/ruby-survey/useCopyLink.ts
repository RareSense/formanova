/** Copying a talk link (with a short "Copied"), and the counts' plural words. Shared by the survey admin parts. */
import { useState } from 'react';

import { trackSurveyLinkCopied } from '@/lib/posthog-events';
import { talkLink } from '@/lib/ruby-survey/campaign';

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Copies a talk link; shows "Copied" for a moment. */
export function useCopyLink() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (token: string, personal: boolean) => {
    try {
      await navigator.clipboard.writeText(talkLink(token));
      trackSurveyLinkCopied({ personal });
      setCopied(token);
      setTimeout(() => setCopied((c) => (c === token ? null : c)), 1500);
    } catch {
      /* clipboard blocked: nothing to undo */
    }
  };
  return { copied, copy };
}

