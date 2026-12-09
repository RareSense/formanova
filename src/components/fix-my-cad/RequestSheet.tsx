/**
 * "My request": what the user asked for (editable for this fix; the original
 * is shown beside any edit) and the pictures, theirs and newly added.
 */
import { useRef } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthenticatedImageState } from '@/hooks/useAuthenticatedImage';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import type { AddedPicture } from '@/lib/fix-my-cad/storage';
import { FixSheet } from './FixSheet';

export interface FixInputs {
  status: 'loading' | 'ready' | 'failed';
  photos: string[];
}

export interface RequestSheetProps {
  facts: RequestFacts;
  edits: Partial<RequestFacts>;
  inputs: FixInputs;
  pictures: AddedPicture[];
  /** A phone or tablet, where a camera button makes sense. */
  touch: boolean;
  onEdit: (field: keyof RequestFacts, value: string) => void;
  onAddFiles: (files: File[]) => void;
  onNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
  onMark: (url: string) => void;
  onSpecSheet?: () => void;
  onClose: () => void;
}

const FIELDS: { key: keyof RequestFacts; label: string }[] = [
  { key: 'pieceType', label: 'Piece' },
  { key: 'size', label: 'Size' },
  { key: 'metal', label: 'Metal' },
  { key: 'weightAsked', label: 'Weight asked for' },
];
const INPUT = 'w-full border border-input bg-background px-3 text-base text-foreground';

function Photo({ url, alt }: { url: string; alt: string }) {
  const { src, failed } = useAuthenticatedImageState(url);
  if (failed) {
    return <div className="flex h-20 w-20 shrink-0 items-center justify-center border border-border text-center text-xs">Not loaded</div>;
  }
  return <img src={src ?? undefined} alt={alt} className="h-20 w-20 shrink-0 border border-border bg-black object-contain" />;
}

export function RequestSheet(props: RequestSheetProps) {
  const { facts, edits, inputs, pictures, touch } = props;
  const file = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const value = (key: keyof RequestFacts) => edits[key] ?? facts[key];
  // "Not given" is a statement about the request, so it waits until the request is in.
  const wordsEmpty = { loading: 'Loading...', failed: 'Could not load', ready: 'Not given' }[inputs.status];
  const original = (key: keyof RequestFacts) =>
    edits[key] !== undefined && edits[key] !== facts[key] && (
      <p className="mt-1 break-words text-xs text-muted-foreground">
        {key === 'words' ? 'You first wrote' : 'Before'}: {facts[key] || 'Not given'}
      </p>
    );
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    props.onAddFiles(Array.from(e.target.files ?? []));
    e.target.value = '';
  };
  const markButton = (url: string, name: string) => (
    <Button type="button" variant="outline" className="h-11 px-4" onClick={() => props.onMark(url)} aria-label={`Mark ${name}`}>
      Open and mark
    </Button>
  );

  return (
    <FixSheet title="My request" onClose={props.onClose}>
      <label className="block text-sm text-muted-foreground">
        Your words
        <textarea
          rows={3}
          aria-label="Your words"
          placeholder={wordsEmpty}
          value={value('words')}
          onChange={(e) => props.onEdit('words', e.target.value)}
          className={`${INPUT} mt-1 py-2`}
        />
      </label>
      {original('words')}
      <div className="mt-3 grid grid-cols-2 gap-3">
        {FIELDS.map(({ key, label }) => (
          <div key={key}>
            <label className="block text-sm text-muted-foreground">
              {label}
              <input
                aria-label={label}
                placeholder="Not given"
                value={value(key)}
                onChange={(e) => props.onEdit(key, e.target.value)}
                className={`${INPUT} mt-1 h-11`}
              />
            </label>
            {original(key)}
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm">
        <span className="text-muted-foreground">Estimated weight of this version: </span>
        {facts.weightMade || 'Not given'}
      </p>
      {props.onSpecSheet && (
        <Button type="button" variant="outline" className="mt-2 h-11 px-4" onClick={props.onSpecSheet}>Download spec sheet</Button>
      )}

      <h3 className="mt-5 font-display text-xl uppercase tracking-[0.08em]">My pictures</h3>
      {inputs.status === 'loading' && <p className="mt-2 text-sm text-muted-foreground">Loading your original photos...</p>}
      {inputs.status === 'failed' && (
        <p className="mt-2 text-sm text-muted-foreground">Could not load your original words and photos. Close this screen and try again.</p>
      )}
      {inputs.status === 'ready' && inputs.photos.length === 0 && (
        <p className="mt-2 text-sm text-muted-foreground">No original photos were given.</p>
      )}
      <ul className="mt-2 space-y-3">
        {inputs.photos.map((url, i) => (
          <li key={url} className="flex items-center gap-3">
            <Photo url={url} alt={`Your photo ${i + 1}`} />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
              <span className="text-sm">Your photo {i + 1}</span>
              {markButton(url, `your photo ${i + 1}`)}
            </div>
          </li>
        ))}
        {pictures.map((picture, i) => (
          <li key={picture.id} className="flex items-start gap-3">
            <Photo url={picture.src} alt={`Added picture ${i + 1}`} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <input
                aria-label={`Note for added picture ${i + 1}`}
                placeholder="What is this picture for?"
                value={picture.note}
                onChange={(e) => props.onNote(picture.id, e.target.value)}
                className={`${INPUT} h-11`}
              />
              <div className="grid grid-cols-2 gap-2">
                {markButton(picture.src, `added picture ${i + 1}`)}
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 px-4"
                  onClick={() => props.onRemove(picture.id)}
                  aria-label={`Remove added picture ${i + 1}`}
                >
                  Remove
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className={`mt-4 grid gap-2 ${touch ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <Button type="button" className="h-11 gap-2 px-4" onClick={() => file.current?.click()}>
          <ImagePlus className="h-4 w-4" /> Add a picture
        </Button>
        {touch && (
          <Button type="button" variant="outline" className="h-11 gap-2 px-4" onClick={() => camera.current?.click()}>
            <Camera className="h-4 w-4" /> Take a photo
          </Button>
        )}
      </div>
      {!touch && <p className="mt-2 text-xs text-muted-foreground">You can also paste a picture.</p>}
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={pick} data-testid="add-file" />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
    </FixSheet>
  );
}
