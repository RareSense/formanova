/**
 * Under the piece (owner 2026-12-10): every picture they gave, in one row (a tap
 * opens it big in place of the piece, ready to draw on), and their request in
 * their own words, editable right there with Save / Cancel.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, Diamond, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthenticatedImageState } from '@/hooks/useAuthenticatedImage';
import type { AddedPicture } from '@/lib/fix-my-cad/storage';

export interface InspectStripProps {
  photos: string[];
  pictures: AddedPicture[];
  /** The picture open in place of the piece, if any. */
  openUrl: string | null;
  /** Their request as it stands now (their edit, or what they first wrote). Empty: no request line. */
  words: string;
  onOpen: (url: string) => void;
  onAddFiles: (files: File[]) => void;
  onSaveWords: (words: string) => void;
}

const SAVED_MS = 2000;

function Thumb({ url, label, open, onOpen }: { url: string; label: string; open: boolean; onOpen: () => void }) {
  const { src, failed } = useAuthenticatedImageState(url);
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={open}
      onClick={onOpen}
      className={`h-12 w-12 shrink-0 overflow-hidden border-2 bg-black lg:h-14 lg:w-14 ${open ? 'border-primary' : 'border-border'}`}
    >
      {failed ? <span className="text-[10px] text-white">Not loaded</span> : <img src={src ?? undefined} alt="" className="h-full w-full object-cover" />}
    </button>
  );
}

export function InspectStrip({ photos, pictures, openUrl, words, onOpen, onAddFiles, onSaveWords }: InspectStripProps) {
  const file = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(words);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), SAVED_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  const edit = () => { setDraft(words); setEditing(true); };
  const save = () => {
    const next = draft.trim();
    if (next && next !== words) onSaveWords(next);
    setEditing(false);
    setSaved(true);
  };
  const keys = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); }
    if (e.key === 'Escape') { e.preventDefault(); setEditing(false); }
  };

  return (
    <div data-testid="inspect-strip" className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-background p-2 lg:flex-nowrap lg:gap-4 lg:p-3">
      <div role="list" aria-label="Your pictures" className="flex min-w-0 max-w-[50%] shrink-0 gap-2 overflow-x-auto">
        {photos.map((url, i) => (
          <div role="listitem" key={url}>
            <Thumb url={url} label={`Open your photo ${i + 1}`} open={openUrl === url} onOpen={() => onOpen(url)} />
          </div>
        ))}
        {pictures.map((p, i) => (
          <div role="listitem" key={p.id}>
            <Thumb url={p.src} label={`Open added picture ${i + 1}`} open={openUrl === p.src} onOpen={() => onOpen(p.src)} />
          </div>
        ))}
        <button
          type="button"
          aria-label="Upload a picture"
          title="Upload a picture"
          onClick={() => file.current?.click()}
          className="flex h-12 w-12 shrink-0 items-center justify-center border-2 border-dashed border-border bg-card lg:h-14 lg:w-14"
        >
          <Diamond className="h-6 w-6 text-primary lg:h-9 lg:w-9" />
        </button>
        <input
          type="file"
          accept="image/*"
          multiple
          hidden
          ref={file}
          onChange={(e) => { onAddFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }}
        />
      </div>

      {words && (editing ? (
        <div className="flex min-w-0 flex-1 basis-full flex-col gap-2 lg:basis-auto lg:flex-row lg:items-center">
          <textarea
            aria-label="Edit your request"
            rows={2}
            autoFocus
            value={draft}
            maxLength={1000}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={keys}
            className="w-full resize-none rounded-none border border-input bg-background px-3 py-2 text-base text-foreground"
          />
          <div className="grid shrink-0 grid-cols-2 gap-2 lg:w-60">
            <Button type="button" className="h-11 rounded-none px-4" onClick={save}>Save</Button>
            <Button type="button" variant="outline" className="h-11 rounded-none px-4" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <p className="min-w-0 flex-1 text-sm leading-snug">
            <span className="sr-only font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground lg:not-sr-only lg:mb-0.5 lg:block">Your request</span>
            <span className="line-clamp-2 break-words">{words}</span>
          </p>
          {saved && (
            <span role="status" className="flex shrink-0 items-center gap-1 text-xs text-primary">
              <Check className="h-4 w-4" aria-hidden="true" /> Saved!
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            aria-label="Edit your request"
            title="Edit your request"
            onClick={edit}
            className="h-11 w-11 shrink-0 rounded-none p-0 hover:bg-accent"
          >
            <Pencil className="h-4 w-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}
