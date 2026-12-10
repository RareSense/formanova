/**
 * The inline editor for one line of the original request, with the same control
 * the request form uses: the jewelry types for the piece, the grouped metal
 * list, a number of grams for the weight, any text for the dimensions (the form
 * has no size field) and their words.
 * Save checks the value (request-edit.ts); Cancel or Escape leaves the line as
 * it was. While a metal is picked but not saved, the piece shows it (onPreview).
 */
import { useId, useState } from 'react';
import MaterialSphere from '@/components/cad-studio/MaterialSphere';
import { appearanceForAlloy } from '@/components/metal-weight/appearance';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { FIELD_LABEL, PIECE_OPTIONS, metalNamed, metalShown, readEdit, type EditField } from '@/lib/fix-my-cad/request-edit';
import { ALLOY_GROUPS } from '@/lib/metal-weight/alloys';

export interface RequestLineEditorProps {
  field: EditField;
  /** The value the line shows now (their edit or the original). */
  current: string;
  facts: RequestFacts;
  onSave: (value: string) => void;
  onCancel: () => void;
  /** The metal picked and not saved yet; null when the editor closes. */
  onPreview?: (metal: string | null) => void;
}

const FIELD = 'h-11 w-full rounded-none font-body text-[14px]';
/** The number part of "6 g (+/- 10%)". */
const gramsOf = (weight: string) => /^[\d.]+/.exec(weight)?.[0] ?? '';

export function RequestLineEditor({ field, current, facts, onSave, onCancel, onPreview }: RequestLineEditorProps) {
  const id = useId();
  const [draft, setDraft] = useState(() => (field === 'weightAsked' ? gramsOf(current) : field === 'metal' ? metalNamed(current)?.id ?? '' : current));
  const [error, setError] = useState<string | null>(null);
  const label = FIELD_LABEL[field];

  const save = () => {
    const read = readEdit(field, draft, facts);
    if (read.ok === false) { setError(read.error); return; }
    onSave(read.value);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
    if (e.key === 'Enter' && !e.shiftKey && field !== 'metal' && field !== 'pieceType') { e.preventDefault(); save(); }
  };
  const pickMetal = (alloyId: string) => {
    setDraft(alloyId);
    setError(null);
    onPreview?.(metalNamed(alloyId)?.name ?? null);
  };

  return (
    <div data-testid="request-line-editor" className="flex w-full min-w-0 flex-col gap-2" onKeyDown={keys}>
      <label htmlFor={id} className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{label}</label>
      {field === 'metal' && (
        <Select value={draft} onValueChange={pickMetal}>
          <SelectTrigger id={id} aria-label={`New ${label.toLowerCase()}`} className={FIELD}>
            <SelectValue placeholder="Metal" />
          </SelectTrigger>
          {/* Above the Improve screen's z-[100]. */}
          <SelectContent className="z-[200]">
            {ALLOY_GROUPS.map((group) => (
              <SelectGroup key={group.family}>
                <SelectLabel className="text-xs font-medium text-muted-foreground">{group.label}</SelectLabel>
                {group.alloys.map((alloy) => (
                  <SelectItem key={alloy.id} value={alloy.id} className="font-body text-[14px]">
                    <span className="flex items-center gap-2">
                      <MaterialSphere category="metal" preview={appearanceForAlloy(alloy).preview} size={14} />
                      {metalShown(alloy.name)}
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      )}
      {field === 'pieceType' && (
        <Select value={draft} onValueChange={(value) => { setDraft(value); setError(null); }}>
          <SelectTrigger id={id} aria-label="New piece" className={FIELD}>
            <SelectValue placeholder="Piece" />
          </SelectTrigger>
          <SelectContent className="z-[200]">
            {PIECE_OPTIONS.map((piece) => (
              <SelectItem key={piece} value={piece} className="font-body text-[14px]">{piece}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {field === 'weightAsked' && (
        <div className="flex min-w-0 items-center gap-2">
          <Input
            id={id}
            aria-label={`New ${label.toLowerCase()} in grams`}
            type="number"
            inputMode="decimal"
            min="0"
            max="10000"
            step="0.01"
            autoFocus
            value={draft}
            onChange={(e) => { setDraft(e.target.value); setError(null); }}
            className={`${FIELD} min-w-0 flex-1`}
          />
          <span className="shrink-0 text-sm text-muted-foreground">g</span>
        </div>
      )}
      {field === 'dimensions' && (
        <Input
          id={id}
          aria-label="New dimensions"
          placeholder="US 7, 2 mm band"
          autoFocus
          maxLength={200}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setError(null); }}
          className={FIELD}
        />
      )}
      {field === 'words' && (
        <textarea
          id={id}
          aria-label="New words"
          rows={3}
          autoFocus
          maxLength={1500}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setError(null); }}
          className="w-full resize-none rounded-none border border-input bg-background px-3 py-2 text-base text-foreground"
        />
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" className="h-11 rounded-none px-4" onClick={save}>Save</Button>
        <Button type="button" variant="outline" className="h-11 rounded-none px-4" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
