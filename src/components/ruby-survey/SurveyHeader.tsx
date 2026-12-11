/**
 * The open survey's header: its name (click to rename), Open/Closed, counts, the save state, Settings and the
 * one main action, Copy link (the general link).
 */
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2, Pencil, Settings2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { RubyLanguageSelect } from '@/components/sales/RubyCallParts';
import type { CallLanguage } from '@/lib/ruby-call/sales-call-api';
import { MAX_MINUTES, MIN_MINUTES, talkLink, type SurveyCampaign } from '@/lib/ruby-survey/campaign';
import type { SaveState } from '@/lib/ruby-survey/useAutosave';
import { plural, useCopyLink } from '@/lib/ruby-survey/useCopyLink';

function SurveyName({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const [editing, setEditing] = useState(!value);
  const [text, setText] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!editing) setText(value); }, [value, editing]);
  useEffect(() => { if (editing) input.current?.select(); }, [editing]);
  const commit = () => {
    if (text.trim()) { onChange(text); setEditing(false); } else setText(value);
  };

  if (editing) {
    return (
      <Input
        ref={input} aria-label="Name" value={text} maxLength={120} placeholder="Survey name"
        className="h-11 min-w-0 flex-1 border-0 bg-muted/50 px-2 text-2xl font-semibold shadow-none focus-visible:ring-2"
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') { setText(value); if (value) setEditing(false); }
        }}
      />
    );
  }
  return (
    <button
      type="button" aria-label={`Rename ${value}`} onClick={() => setEditing(true)}
      className="group -mx-2 flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <h2 className="font-sans normal-case tracking-normal leading-tight truncate text-2xl font-semibold">{value}</h2>
      <Pencil className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true" />
    </button>
  );
}

function SaveIndicator({ state, problems, onRetry }: { state: SaveState; problems: string[]; onRetry: () => void }) {
  if (state === 'saving') return <span role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Saving…</span>;
  if (state === 'blocked') return <span role="status" className="text-sm text-muted-foreground">Not saved · {problems[0]}</span>;
  if (state === 'error') {
    return (
      <span role="alert" className="flex items-center gap-2 text-sm text-destructive">
        Not saved
        <button type="button" className="underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={onRetry}>Retry</button>
      </span>
    );
  }
  return <span role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground"><Check className="h-3.5 w-3.5" aria-hidden="true" /> Saved</span>;
}

function SettingsPopover({ draft, languages, set }: { draft: SurveyCampaign; languages: CallLanguage[]; set: (p: Partial<SurveyCampaign>) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="h-10 w-10 shrink-0" aria-label="Settings"><Settings2 className="h-4 w-4" /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-5 p-5">
        <p className="font-medium">Settings</p>
        <div className="space-y-2">
          <Label htmlFor="ruby-language" className="text-sm text-muted-foreground">Language</Label>
          <RubyLanguageSelect languages={languages} value={draft.language} onChange={(language) => set({ language })} className="h-10" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="survey-minutes" className="text-sm text-muted-foreground">Length (min)</Label>
          <Input
            id="survey-minutes" type="number" min={MIN_MINUTES} max={MAX_MINUTES} value={draft.max_minutes}
            onChange={(e) => set({ max_minutes: Math.round(Number(e.target.value)) || 0 })}
          />
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Open</span>
          <Switch checked={draft.status === 'active'} onCheckedChange={(on) => set({ status: on ? 'active' : 'paused' })} aria-label="Open" />
        </label>
      </PopoverContent>
    </Popover>
  );
}

interface Props {
  draft: SurveyCampaign;
  languages: CallLanguage[];
  people: number;
  calls: number;
  /** The general link works only once the survey was saved. */
  linkReady: boolean;
  save: { state: SaveState; problems: string[]; retry: () => void };
  onChange: (next: SurveyCampaign) => void;
}

export function SurveyHeader({ draft, languages, people, calls, linkReady, save, onChange }: Props) {
  const set = (patch: Partial<SurveyCampaign>) => onChange({ ...draft, ...patch });
  const { copied, copy } = useCopyLink();
  const open = draft.status === 'active';
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 items-center gap-3">
          <SurveyName value={draft.name} onChange={(name) => set({ name })} />
          <button
            type="button" aria-label={open ? 'Open. Click to close' : 'Closed. Click to open'}
            onClick={() => set({ status: open ? 'paused' : 'active' })}
            className={`flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              open ? 'border-foreground/20 text-foreground hover:bg-muted' : 'border-border text-muted-foreground hover:bg-muted'}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${open ? 'bg-primary' : 'bg-muted-foreground/50'}`} aria-hidden="true" />
            {open ? 'Open' : 'Closed'}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <p className="text-sm text-muted-foreground">{plural(people, 'person', 'people')} · {plural(calls, 'call', 'calls')} · {draft.max_minutes} min</p>
          <SaveIndicator state={save.state} problems={save.problems} onRetry={save.retry} />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <SettingsPopover draft={draft} languages={languages} set={set} />
        <Button className="h-10 flex-1 px-6 md:flex-none" disabled={!linkReady} onClick={() => void copy(draft.link_token, false)}
          title={linkReady ? talkLink(draft.link_token) : 'Saves first'}>
          {copied === draft.link_token ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
          {copied === draft.link_token ? 'Copied' : 'Copy link'}
        </Button>
      </div>
    </div>
  );
}
