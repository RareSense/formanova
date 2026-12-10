/**
 * Their original inputs, grouped (owner 2026-12-10: "no card ... group then stack
 * on one side"). On a desktop a slim column beside the piece: their pictures
 * stacked, the upload tile, then one short line each for piece, metal,
 * dimensions, weight asked and their words. On a phone or tablet the same group
 * is one strip under the piece that swipes sideways.
 *
 * Each of their photos has an X that only MARKS it removed (owner 2026-12-10):
 * nothing is deleted, it shows faded with "Removed" and Undo, and the request
 * says not to use it. A tap on a picture opens it big in place of the piece, ready to draw on. A tap
 * on a line edits it in place (RequestLineEditor); a saved edit shows
 * "was -> now". A line with nothing given shows a one-word "Add", never
 * "unknown"; their words are shown only when they wrote some.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, Diamond, Pencil, Undo2, X } from 'lucide-react';
import { useAuthenticatedImageState } from '@/hooks/useAuthenticatedImage';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { FIELD_LABEL, metalShown, type EditField } from '@/lib/fix-my-cad/request-edit';
import type { AddedPicture } from '@/lib/fix-my-cad/storage';
import { RequestLineEditor } from './RequestLineEditor';

export interface InputsColumnProps {
  photos: string[];
  /** Their original inputs are still being looked up, or could not be found. */
  status?: 'loading' | 'ready' | 'failed';
  pictures: AddedPicture[];
  /** The picture open in place of the piece, if any. */
  openUrl: string | null;
  facts: RequestFacts;
  edits: Partial<RequestFacts>;
  /** Their photos (0-based) marked removed. */
  removed?: number[];
  onRemove?: (index: number) => void;
  onUndoRemove?: (index: number) => void;
  onOpen: (url: string) => void;
  onAddFiles: (files: File[]) => void;
  /** A checked value for one line (request-edit.ts readEdit). */
  onSave: (field: EditField, value: string) => void;
  /** A metal picked in the editor and not saved yet; null when the editor closes. */
  onPreviewMetal: (metal: string | null) => void;
}

const SAVED_MS = 2000;
const LABEL = 'block font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground';
/** Phone: a fixed-size card in the strip. Desktop: a full-width row of the column. */
const ITEM = 'shrink-0 border border-border bg-card lg:w-full lg:border-0 lg:border-b lg:bg-transparent';
const TILE = 'h-16 w-16 shrink-0 overflow-hidden border-2 lg:h-auto lg:w-full lg:aspect-[4/3]';

function Thumb({ url, label, open, onOpen, removed = false }: {
  url: string; label: string; open: boolean; onOpen: () => void; removed?: boolean;
}) {
  const { src, failed } = useAuthenticatedImageState(url);
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={open}
      onClick={onOpen}
      className={`${TILE} block bg-black ${open ? 'border-primary' : 'border-border'}`}
    >
      {failed
        ? <span className="flex h-full w-full items-center justify-center text-[10px] text-white">Not loaded</span>
        : <img src={src ?? undefined} alt="" className={`h-full w-full object-cover ${removed ? 'opacity-30 grayscale' : ''}`} />}
    </button>
  );
}

// A small round mark in the corner; the transparent button around it keeps a 36 px touch area without covering the photo.
const CORNER = 'absolute right-0 top-0 flex h-9 items-center justify-center text-foreground';
const DOT = 'flex h-6 min-w-6 items-center justify-center gap-1 rounded-full bg-background/90 px-1 shadow-sm';

const EDITABLE: EditField[] = ['pieceType', 'metal', 'dimensions', 'weightAsked', 'words'];
/** What a line shows: metal names without "(nickel)". */
const shownValue = (field: EditField, value: string) => (field === 'metal' ? metalShown(value) : value);

export function InputsColumn(props: InputsColumnProps) {
  const { facts, edits } = props;
  const file = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<EditField | null>(null);
  const [saved, setSaved] = useState<EditField | null>(null);
  const open = useRef<HTMLLIElement>(null);

  // On a phone the editor is wider than a card: bring all of it into the strip.
  useEffect(() => {
    if (editing) open.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [editing]);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), SAVED_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  const close = () => {
    if (editing === 'metal') props.onPreviewMetal(null);
    setEditing(null);
  };
  const save = (field: EditField, value: string) => {
    props.onSave(field, value);
    if (field === 'metal') props.onPreviewMetal(null);
    setEditing(null);
    setSaved(field);
  };

  // Every line can be set even when nothing was given, except their words, which only change what is there.
  const shown = EDITABLE.filter((field) => field !== 'words' || (edits.words ?? facts.words));

  return (
    <aside
      aria-label="What you gave us"
      data-testid="inputs-column"
      className="flex shrink-0 items-stretch gap-3 overflow-x-auto overscroll-x-contain border-t border-border bg-background p-3 lg:w-60 lg:flex-col lg:gap-4 lg:overflow-y-auto lg:overflow-x-hidden lg:border-l lg:border-t-0 lg:p-4"
    >
      {props.status === 'loading' && <p role="status" className="shrink-0 self-center text-sm text-muted-foreground lg:self-auto">Loading your inputs…</p>}
      {props.status === 'failed' && <p role="status" className="shrink-0 self-center text-sm text-muted-foreground lg:self-auto">Couldn't load your inputs.</p>}
      <div role="list" aria-label="Your pictures" className="flex shrink-0 gap-3 lg:flex-col">
        {props.photos.map((url, i) => {
          const gone = props.removed?.includes(i) ?? false;
          return (
            <div role="listitem" key={url} className="relative shrink-0">
              <Thumb url={url} label={`Open your photo ${i + 1}`} open={props.openUrl === url} onOpen={() => props.onOpen(url)} removed={gone} />
              {gone ? (
                <>
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-background/90 py-0.5 text-center text-xs font-semibold line-through">Removed</span>
                  <button type="button" aria-label={`Undo remove photo ${i + 1}`} title="Undo" onClick={() => props.onUndoRemove?.(i)} className={`${CORNER} px-1 text-xs`}>
                    <span className={DOT}>
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden pr-1 lg:inline">Undo</span>
                    </span>
                  </button>
                </>
              ) : props.onRemove && (
                <button type="button" aria-label={`Remove photo ${i + 1}`} title="Remove (not deleted)" onClick={() => props.onRemove?.(i)} className={`${CORNER} w-9`}>
                  <span className={DOT}><X className="h-3.5 w-3.5" aria-hidden="true" /></span>
                </button>
              )}
            </div>
          );
        })}
        {props.pictures.map((p, i) => (
          <div role="listitem" key={p.id} className="shrink-0">
            <Thumb url={p.src} label={`Open added picture ${i + 1}`} open={props.openUrl === p.src} onOpen={() => props.onOpen(p.src)} />
          </div>
        ))}
      </div>
      <button
        type="button"
        aria-label="Upload a picture"
        title="Upload a picture"
        onClick={() => file.current?.click()}
        className="flex h-16 w-16 shrink-0 items-center justify-center gap-2 border-2 border-dashed border-border bg-card lg:w-full"
      >
        <Diamond className="h-9 w-9 text-primary" />
        <span aria-hidden="true" className="text-2xl font-semibold leading-none text-primary">+</span>
      </button>
      <input
        type="file"
        accept="image/*"
        multiple
        hidden
        ref={file}
        onChange={(e) => { props.onAddFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }}
      />

      <ul aria-label="Your request" className="flex shrink-0 gap-3 lg:flex-col lg:gap-0">
        {shown.map((field) => {
          const label = FIELD_LABEL[field];
          const original = shownValue(field, facts[field]);
          const now = shownValue(field, edits[field] ?? facts[field]);
          const changed = edits[field] !== undefined && edits[field] !== facts[field];
          if (editing === field) {
            return (
              <li key={field} ref={open} className={`${ITEM} w-[min(20rem,calc(100vw-2rem))] p-3 lg:px-0`}>
                <RequestLineEditor
                  field={field}
                  current={edits[field] ?? facts[field]}
                  facts={facts}
                  onSave={(value) => save(field, value)}
                  onCancel={close}
                  onPreview={props.onPreviewMetal}
                />
              </li>
            );
          }
          const name = `Change ${label.toLowerCase()}: ${now || 'add'}${changed && original ? `, was ${original}` : ''}`;
          return (
            <li key={field} className={`${ITEM} ${field === 'words' || field === 'dimensions' || changed ? 'w-52' : 'w-44'} lg:w-full`}>
              <button
                type="button"
                aria-label={name}
                title={`Change ${label.toLowerCase()}`}
                onClick={() => { if (editing === 'metal') props.onPreviewMetal(null); setEditing(field); }}
                className="flex h-16 w-full min-w-0 items-center gap-2 px-3 text-left hover:bg-accent lg:h-auto lg:min-h-11 lg:px-1 lg:py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className={LABEL}>{label}</span>
                  {/* An edited line: what they first asked, struck through, above what it is now. */}
                  {changed && original && (
                    <span className="block truncate text-xs text-muted-foreground">
                      <s>{original}</s><span aria-hidden="true"> →</span>
                    </span>
                  )}
                  <span className={`block text-sm ${field === 'words' || field === 'dimensions' ? 'line-clamp-2 break-words lg:line-clamp-3' : 'truncate'}`}>
                    {now
                      ? <span className={changed ? 'font-medium' : undefined}>{now}</span>
                      : <span className="mt-1 inline-flex border border-primary px-3 py-0.5 text-xs text-primary">Add</span>}
                  </span>
                </span>
                {saved === field
                  ? <span role="status" className="flex shrink-0 items-center gap-1 text-xs text-primary"><Check className="h-4 w-4" aria-hidden="true" /> Saved!</span>
                  : now && <Pencil className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
