/** A centred sheet above the piece, in the sales call's card look. Escape, the cross or the backdrop closes it. */
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function FixSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    card.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, []);

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-background/70 p-3 backdrop-blur-sm"
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="flex max-h-full w-full max-w-lg flex-col border-2 border-foreground bg-background text-foreground shadow-[4px_4px_0_hsl(var(--formanova-hero-accent)/0.6)] outline-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b-2 border-foreground p-3 pl-4">
          <h2 className="font-display text-2xl uppercase tracking-[0.08em]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4">{children}</div>
      </div>
    </div>
  );
}
