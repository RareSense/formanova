/** Text that reads like plain text and edits in place: a borderless textarea that grows with its content. */
import { forwardRef, useEffect, useImperativeHandle, useRef, type TextareaHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & { value: string; onChange: (v: string) => void };

export const PlainText = forwardRef<HTMLTextAreaElement, Props>(({ value, onChange, className, ...rest }, ref) => {
  const el = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => el.current as HTMLTextAreaElement);
  useEffect(() => {
    const t = el.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
  }, [value]);
  // Grow again when the width changes (layout settling, fonts, window resize), or a wrapped last line is cut off.
  useEffect(() => {
    const t = el.current;
    if (!t || typeof ResizeObserver === 'undefined') return undefined;
    let width = t.clientWidth;
    const watch = new ResizeObserver(() => {
      if (t.clientWidth === width) return;
      width = t.clientWidth;
      t.style.height = 'auto';
      t.style.height = `${t.scrollHeight}px`;
    });
    watch.observe(t);
    return () => watch.disconnect();
  }, []);
  return (
    <textarea
      ref={el} rows={1} value={value} onChange={(e) => onChange(e.target.value)}
      className={cn(
        'block w-full resize-none overflow-hidden rounded-md bg-transparent px-2 py-1.5 leading-relaxed outline-none transition-colors',
        'placeholder:text-muted-foreground/70 hover:bg-muted/50 focus:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
      {...rest}
    />
  );
});
PlainText.displayName = 'PlainText';
