/**
 * The Revise My CAD popup (owner 2026-12-10): one bold title, two stacked options
 * of exactly the same size and style. "Talk it through" opens the screen with
 * Ruby; "Mark it up" opens it with no call and no AI. Close (X, Escape, tap outside)
 * changes nothing.
 */
import { useRef } from 'react';
import { PenLine, Phone } from 'lucide-react';
import { CAD_RESULT_ACTION_SIZE } from '@/components/downloads/CadDownloadMenu';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export type ReviseMode = 'call' | 'nocall';

/** The CAD page's own button size (the Download / Revise bar), in the site's outline Button, with a dark border. */
const OPTION = cn(CAD_RESULT_ACTION_SIZE, 'w-full rounded-none border-2 border-foreground bg-muted/40 font-bold text-foreground shadow-none hover:bg-muted focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:bg-muted');

/** Every word of the popup, in one place, so the owner's wording can be swapped here. */
const REVISE_WORDS = {
  title: 'How do you want to revise?',
  call: { label: 'Talk it through', line: 'Call with AI and draw.' },
  nocall: { label: 'Mark it up', line: 'Draw and write, no call.' },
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
        className="flex w-[min(380px,calc(100vw-32px))] max-w-none flex-col gap-6 rounded-none border-2 border-foreground p-6 shadow-none focus:outline-none sm:rounded-none"
      >
        <DialogTitle className="px-8 text-center font-body text-2xl font-bold normal-case leading-tight tracking-normal">{REVISE_WORDS.title}</DialogTitle>
        <div className="flex flex-col gap-4">
          {OPTIONS.map(({ mode, Icon, label, line }) => (
            <div key={mode} className="flex flex-col gap-1.5">
              <Button type="button" variant="outline" data-option={mode} aria-describedby={`revise-${mode}`} onClick={() => onPick(mode)} className={OPTION}>
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                {label}
              </Button>
              <p id={`revise-${mode}`} className="text-center text-sm text-muted-foreground">{line}</p>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
