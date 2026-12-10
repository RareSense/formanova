/**
 * The Revise My CAD popup (owner 2026-12-10): two big equal options and nothing
 * else. "Call AI" opens the screen with Ruby; "No call" opens the same screen
 * with no call and no AI. Close (X, Escape, tap outside) changes nothing.
 */
import { PenLine, Phone } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export type ReviseMode = 'call' | 'nocall';

const OPTION =
  'flex min-h-[132px] flex-col items-center justify-center gap-2 border border-border px-4 py-5 text-center ' +
  'transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]';

export function ReviseChoice({ onPick, onClose }: { onPick: (mode: ReviseMode) => void; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="w-[calc(100%-2rem)] max-w-md rounded-none p-6 pt-12">
        <DialogTitle className="sr-only">Revise My CAD</DialogTitle>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => onPick('call')} className={`${OPTION} bg-foreground text-background hover:opacity-90`}>
            <Phone className="h-6 w-6" aria-hidden="true" />
            <span className="text-base font-bold">Call AI</span>
            <span className="text-xs opacity-80">Talk and draw.</span>
          </button>
          <button type="button" onClick={() => onPick('nocall')} className={`${OPTION} bg-background text-foreground hover:bg-muted`}>
            <PenLine className="h-6 w-6" aria-hidden="true" />
            <span className="text-base font-bold">No call</span>
            <span className="text-xs text-muted-foreground">Draw and write.</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
