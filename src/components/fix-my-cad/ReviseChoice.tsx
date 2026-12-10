/**
 * The Revise My CAD popup (owner 2026-12-10): like the Done For You popup, one
 * call: Ruby's orb, a bold title, one short line and one call button. Close
 * (X, Escape, tap outside) changes nothing. The no-call and submit-directly
 * options were dropped from the popup by the owner.
 */
import { Phone } from 'lucide-react';
import { RubyOrb } from '@/components/sales/RubyOrb';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export type ReviseMode = 'call' | 'nocall' | 'direct';

/** Every word of the popup, in one place (owner 2026-12-10: one call popup, orb, bold title, one short line). */
const REVISE_WORDS = {
  title: 'Talk to AI',
  line: 'Speak with AI while you turn and draw on your 3D design.',
  button: 'Start call',
} as const;

export function ReviseChoice({ onPick, onClose }: {
  onPick: (mode: ReviseMode) => void;
  onClose: () => void;
  admin?: boolean;
  direct?: boolean;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[calc(100%-2rem)] max-w-[420px] border-2 border-[hsl(var(--formanova-hero-accent))] p-8 text-center sm:rounded-none"
      >
        <RubyOrb level={0.15} calm className="mx-auto w-28" />
        <DialogTitle asChild>
          <h2 className="mt-4 font-display text-3xl leading-tight tracking-wide sm:text-4xl">{REVISE_WORDS.title}</h2>
        </DialogTitle>
        <p className="mt-3 text-base text-muted-foreground">{REVISE_WORDS.line}</p>
        <Button type="button" size="lg" data-option="call" onClick={() => onPick('call')} className="mt-8 w-full">
          <Phone className="mr-2 h-4 w-4" aria-hidden="true" />
          {REVISE_WORDS.button}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
