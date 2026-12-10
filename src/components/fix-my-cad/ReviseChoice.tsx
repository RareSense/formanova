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
  line: 'Speak with AI while you mark problems on your CAD.',
  button: 'Start call',
  /** The browser asks for the mic next; this says so first (owner OK 2026-12-10). */
  mic: 'Uses your microphone.',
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
        className="w-full max-w-[480px] border-2 border-[hsl(var(--formanova-hero-accent))] px-8 pb-8 pt-10 text-center max-sm:bottom-0 max-sm:top-auto max-sm:translate-y-0 max-sm:border-x-0 max-sm:border-b-0 sm:w-[calc(100%-2rem)] sm:rounded-none"
      >
        <RubyOrb level={0.2} className="mx-auto w-44" />
        <DialogTitle asChild>
          <h2 className="mt-6 font-display text-4xl leading-tight tracking-wide sm:text-5xl">{REVISE_WORDS.title}</h2>
        </DialogTitle>
        <p className="mt-3 text-lg text-muted-foreground">{REVISE_WORDS.line}</p>
        <Button type="button" size="lg" data-option="call" onClick={() => onPick('call')} className="mt-8 h-14 w-full text-lg">
          <Phone className="mr-2 h-5 w-5" aria-hidden="true" />
          {REVISE_WORDS.button}
        </Button>
        <p className="mt-3 text-sm text-muted-foreground">{REVISE_WORDS.mic}</p>
      </DialogContent>
    </Dialog>
  );
}
