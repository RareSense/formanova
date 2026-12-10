/**
 * One marked picture the user added, shown in the chat as their own picture
 * bubble, like sending a photo in a messenger (owner 2026-12-10): tap it to see
 * it big, a comment box under it that grows as they type, and Delete (with Undo
 * in the chat). The comment travels with the change when it is submitted.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface Annotation {
  id: string;
  /** Its number in their list of changes. */
  n: number;
  picture: string;
  /** Their words for the change. */
  text: string;
  note: string;
  at: number;
}

export function AnnotationBubble({ item, onComment, onCommentDone, onDelete, onEnlarge }: {
  item: Annotation;
  onComment: (text: string) => void;
  /** They left the box: Ruby is told what they wrote. */
  onCommentDone: () => void;
  onDelete: () => void;
  onEnlarge: () => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  // Grows with the words, like a messenger's box; scrolls inside after about six lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [item.note]);

  return (
    <div data-testid="annotation" className="flex w-[78%] max-w-[18rem] flex-col self-end border-2 border-foreground bg-card">
      <button type="button" aria-label={`See marked picture ${item.n} big`} onClick={onEnlarge} className="block bg-black">
        <img src={item.picture} alt={`Marked picture ${item.n}`} className="max-h-48 w-full object-contain" />
      </button>
      <p className="break-words px-3 pt-2 text-sm">{item.text}</p>
      <div className="flex items-end gap-1 p-2">
        <textarea
          ref={box}
          rows={1}
          aria-label={`Comment on marked picture ${item.n}`}
          placeholder="Add a comment"
          value={item.note}
          maxLength={1000}
          onChange={(e) => onComment(e.target.value)}
          onBlur={onCommentDone}
          className="min-h-11 min-w-0 flex-1 resize-none border border-input bg-background px-3 py-2 text-base leading-snug text-foreground"
        />
        <Button
          type="button"
          variant="ghost"
          aria-label={`Delete marked picture ${item.n}`}
          title="Delete"
          onClick={onDelete}
          className="h-11 w-11 shrink-0 rounded-none p-0"
        >
          <Trash2 className="h-5 w-5" />
        </Button>
      </div>
    </div>
  );
}

/** A marked picture shown big over everything; X or Escape closes it. */
export function EnlargedPicture({ src, label, onClose }: { src: string; label: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-label={label} aria-modal="true" className="fixed inset-0 z-[150] flex items-center justify-center bg-black/90 p-4">
      <img src={src} alt={label} className="max-h-full max-w-full object-contain" />
      <Button
        type="button"
        variant="outline"
        aria-label="Close the big picture"
        title="Close"
        onClick={onClose}
        className="absolute right-3 top-3 h-11 w-11 rounded-none p-0"
      >
        <X className="h-5 w-5" />
      </Button>
    </div>
  );
}
