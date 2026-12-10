/**
 * The Revise My CAD popup (owner 2026-12-10, from the owner's reference layout, in
 * the site's own fonts and buttons): a heading, one card per way to revise (icon,
 * title, one line, a full-width button) and a short footer. "Talk to AI" opens the
 * screen with Ruby. "Draw and write" (no call, no AI) shows only with its flag on,
 * or after an admin taps "Show no-call option". Close (X, Escape, tap outside)
 * changes nothing. Thin borders, no shadow, no glow.
 */
import { useState } from 'react';
import { AudioLines, PenLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { isFixMyCadNoCallEnabled } from '@/lib/feature-flags';
import { cn } from '@/lib/utils';

export type ReviseMode = 'call' | 'nocall';

/** Every word of the popup, in one place, so the owner's wording can be swapped here. */
const REVISE_WORDS = {
  /** With both cards. */
  title: 'How do you want to revise your CAD?',
  /** With "Talk to AI" alone. */
  titleOne: 'Revise your CAD',
  footer: 'Review your changes before submitting.',
  showNoCall: 'Show no-call option',
  call: { title: 'Talk to AI', line: 'Speak and draw on your CAD to explain changes.', button: 'Start AI call' },
  nocall: { title: 'Draw and write', line: 'Mark your CAD and write what needs to change.', button: 'Revise manually' },
} as const;

const CARDS = [
  { mode: 'call' as const, Icon: AudioLines, variant: 'default' as const, ...REVISE_WORDS.call },
  { mode: 'nocall' as const, Icon: PenLine, variant: 'outline' as const, ...REVISE_WORDS.nocall },
];

/** An admin's "Show no-call option", kept for this browser tab. */
const SHOW_KEY = 'formanova_fix_show_no_call';

export function ReviseChoice({ onPick, onClose, admin = false }: {
  onPick: (mode: ReviseMode) => void;
  onClose: () => void;
  /** Admins can show the hidden "Draw and write" card (owner 2026-12-10: to demo both). */
  admin?: boolean;
}) {
  const flagOn = isFixMyCadNoCallEnabled();
  const [shown, setShown] = useState(() => admin && sessionStorage.getItem(SHOW_KEY) === '1');
  const cards = flagOn || shown ? CARDS : CARDS.slice(0, 1);
  const two = cards.length > 1;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        aria-describedby={undefined}
        // No focus ring on a button when it opens (as Done For You); Tab still shows it.
        onOpenAutoFocus={(e) => e.preventDefault()}
        className={cn(
          'max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] gap-0 overflow-y-auto border border-border p-6 shadow-none sm:rounded-none',
          two ? 'max-w-[720px]' : 'max-w-[380px]',
        )}
      >
        <DialogTitle asChild>
          <h2 className="pr-10 font-display text-3xl leading-tight tracking-wide sm:text-4xl">{two ? REVISE_WORDS.title : REVISE_WORDS.titleOne}</h2>
        </DialogTitle>
        <div className={cn('mt-6 grid gap-4', two && 'sm:grid-cols-2')}>
          {cards.map(({ mode, Icon, variant, title, line, button }) => (
            <section key={mode} aria-label={title} className="flex flex-col items-center border border-border p-5 text-center">
              <Icon className="h-8 w-8" aria-hidden="true" />
              <p className="mt-4 text-lg font-semibold">{title}</p>
              <p className="mb-5 mt-2 text-sm text-muted-foreground">{line}</p>
              <Button type="button" variant={variant} data-option={mode} onClick={() => onPick(mode)} className="mt-auto h-12 w-full rounded-none text-base font-semibold">
                {button}
              </Button>
            </section>
          ))}
        </div>
        {admin && !flagOn && !shown && (
          <button
            type="button"
            className="mx-auto mt-4 block text-xs text-muted-foreground underline"
            onClick={() => { sessionStorage.setItem(SHOW_KEY, '1'); setShown(true); }}
          >
            {REVISE_WORDS.showNoCall}
          </button>
        )}
        <p className="mt-4 text-center text-sm text-muted-foreground">{REVISE_WORDS.footer}</p>
      </DialogContent>
    </Dialog>
  );
}
