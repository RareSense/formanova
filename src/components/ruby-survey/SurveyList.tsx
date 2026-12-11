/** The Ruby Studio call list: a sidebar on wide screens, a dropdown on phones while a call is open. */
import { Loader2, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { SurveyCampaign } from '@/lib/ruby-survey/campaign';
import { plural } from '@/lib/ruby-survey/useCopyLink';

interface Props {
  list: SurveyCampaign[];
  callCount: (id: string) => number;
  openId: string | null;
  loading: boolean;
  failed: boolean;
  onPick: (c: SurveyCampaign) => void;
  onNew: () => void;
}

const Dot = ({ open }: { open: boolean }) => (
  <span className={`h-2 w-2 shrink-0 rounded-full ${open ? 'bg-primary' : 'border border-muted-foreground/60'}`} aria-hidden="true" />
);

export function SurveyList({ list, callCount, openId, loading, failed, onPick, onNew }: Props) {
  return (
    <div className="space-y-4">
      <div className="flex h-10 items-center justify-between gap-3 px-3">
        <h1 className="font-sans normal-case tracking-normal leading-tight text-base font-semibold">Ruby Studio</h1>
        <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="New call" onClick={onNew}><Plus className="h-4 w-4" /></Button>
      </div>
      {loading && <p className="flex items-center gap-2 px-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading</p>}
      {failed && <p role="alert" className="px-3 text-sm text-destructive">Could not load.</p>}
      {!loading && !failed && list.length === 0 && <p className="px-3 text-sm text-muted-foreground">No calls yet.</p>}
      <nav aria-label="Calls list">
        <ul className="space-y-1">
          {list.map((c) => (
            <li key={c.id}>
              <button
                type="button" aria-current={c.id === openId ? 'page' : undefined} onClick={() => onPick(c)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  c.id === openId ? 'bg-muted' : 'hover:bg-muted/60'}`}
              >
                <Dot open={c.status === 'active'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.name || 'Untitled'}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    <span className="sr-only">{c.status === 'active' ? 'Open' : 'Closed'} · </span>
                    {plural(c.invites.length, 'person', 'people')} · {plural(callCount(c.id), 'call', 'calls')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** Phone: switch calls from a dropdown at the top. */
export function SurveySwitcher({ list, openId, onPick, onNew }: Pick<Props, 'list' | 'openId' | 'onPick' | 'onNew'>) {
  const known = list.some((c) => c.id === openId);
  return (
    <div className="flex items-center gap-2">
      <Select value={known ? openId : undefined} onValueChange={(id) => { const c = list.find((x) => x.id === id); if (c) onPick(c); }}>
        <SelectTrigger aria-label="Call" className="h-10 min-w-0 flex-1"><SelectValue placeholder="New call" /></SelectTrigger>
        <SelectContent>
          {list.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              <span className="flex items-center gap-2"><Dot open={c.status === 'active'} />{c.name || 'Untitled'}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button variant="outline" size="icon" className="h-10 w-10 shrink-0" aria-label="New call" onClick={onNew}><Plus className="h-4 w-4" /></Button>
    </div>
  );
}
