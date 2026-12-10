/**
 * The Revise My CAD popup (owner 2026-12-10), in the style of the Done For You
 * popup: accent border, display heading, the site's own large buttons. Two equal
 * options: "Talk it through" opens the screen with Ruby; "Mark it up" opens it
 * with no call and no AI. Close (X, Escape, tap outside) changes nothing.
 */
import { PenLine, Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export type ReviseMode = 'call' | 'nocall';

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
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        aria-describedby={undefined}
        // No focus ring on a button when it opens (as Done For You); Tab still shows it.
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[calc(100%-2rem)] max-w-[420px] border-2 border-[hsl(var(--formanova-hero-accent))] p-8 text-center"
      >
        <DialogTitle asChild>
          <h2 className="font-display text-3xl leading-tight tracking-wide sm:text-4xl">{REVISE_WORDS.title}</h2>
        </DialogTitle>
        <div className="mt-4 flex flex-col gap-5">
          {OPTIONS.map(({ mode, Icon, label, line }) => (
            <div key={mode} className="flex flex-col gap-2">
              <Button
                type="button"
                size="lg"
                variant="outline"
                data-option={mode}
                aria-describedby={`revise-${mode}`}
                onClick={() => onPick(mode)}
                className="w-full border-2 border-foreground"
              >
                <Icon className="mr-2 h-4 w-4" aria-hidden="true" />
                {label}
              </Button>
              <p id={`revise-${mode}`} className="text-sm text-muted-foreground">{line}</p>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
