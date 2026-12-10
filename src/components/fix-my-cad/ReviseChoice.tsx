/**
 * The Revise My CAD popup (owner 2026-12-10): a square, one short title, two
 * options of exactly the same size and style. "Call AI" opens the screen with
 * Ruby; "No call" opens it with no call and no AI. Close (X, Escape, tap outside)
 * changes nothing.
 */
import { useRef } from 'react';
import { PenLine, Phone } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export type ReviseMode = 'call' | 'nocall';

const OPTION =
  'flex min-h-0 flex-1 items-center gap-4 border-2 border-foreground bg-muted/40 px-5 text-left text-foreground ' +
  'transition-colors hover:bg-muted focus:outline-none focus-visible:bg-muted';
const LINE = 'block text-sm text-muted-foreground';

/** Every word of the popup, in one place, so the owner's wording can be swapped here. */
const REVISE_WORDS = {
  title: 'How do you want to revise?',
  call: { label: 'Call AI', line: 'Talk and draw.' },
  nocall: { label: 'No call', line: 'Draw and write.' },
} as const;

const OPTIONS = [
  { mode: 'call' as const, Icon: Phone, ...REVISE_WORDS.call },
  { mode: 'nocall' as const, Icon: PenLine, ...REVISE_WORDS.nocall },
];

export function ReviseChoice({ onPick, onClose }: { onPick: (mode: ReviseMode) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        ref={box}
        aria-describedby={undefined}
        // The dialog takes focus, not the first option: no ring on open.
        onOpenAutoFocus={(e) => { e.preventDefault(); box.current?.focus(); }}
        // Plain and flat (owner): no shadow, glow or ring; one dark border.
        className="flex aspect-square w-[min(360px,calc(100vw-32px))] max-w-none flex-col gap-4 rounded-none border-2 border-foreground p-5 pt-6 shadow-none focus:outline-none sm:rounded-none"
      >
        <DialogTitle className="pr-10 font-body text-2xl font-semibold normal-case leading-tight tracking-normal">{REVISE_WORDS.title}</DialogTitle>
        {OPTIONS.map(({ mode, Icon, label, line }) => (
          <button key={mode} type="button" data-option={mode} onClick={() => onPick(mode)} className={OPTION}>
            <Icon className="h-7 w-7 shrink-0" aria-hidden="true" />
            <span>
              <span className="block text-lg font-bold">{label}</span>
              <span className={LINE}>{line}</span>
            </span>
          </button>
        ))}
      </DialogContent>
    </Dialog>
  );
}
