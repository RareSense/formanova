/** People: one link per person, in a plain table; adding or editing a person opens a side sheet. */
import { useState, type ReactNode } from 'react';
import { Check, Copy, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { blankInvite, type SurveyCampaign, type SurveyInvite } from '@/lib/ruby-survey/campaign';
import { callsFor, type SurveyCallRow } from '@/lib/ruby-survey/survey-calls';
import { useCopyLink } from '@/lib/ruby-survey/useCopyLink';

const Field = ({ id, label, hint, children }: { id: string; label: string; hint: string; children: ReactNode }) => (
  <div className="space-y-2">
    <Label htmlFor={id} className="text-sm font-medium">{label}</Label>
    {children}
    <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>
  </div>
);
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

function PersonSheet({ invite, isNew, onDone, onRemove, onClose }: {
  invite: SurveyInvite | null; isNew: boolean; onDone: (i: SurveyInvite) => void; onRemove: () => void; onClose: () => void;
}) {
  const [form, setForm] = useState<SurveyInvite | null>(invite);
  const [from, setFrom] = useState(invite);
  if (invite !== from) { setFrom(invite); setForm(invite); }
  const set = (patch: Partial<SurveyInvite>) => form && setForm({ ...form, ...patch });
  return (
    <Sheet open={!!invite} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md" onOpenAutoFocus={(e) => { if (!isNew) e.preventDefault(); }}>
        <SheetHeader className="space-y-1 border-b border-border px-6 py-5 text-left">
          <SheetTitle className="font-sans normal-case tracking-normal leading-tight text-xl font-semibold">{isNew ? 'Add person' : form?.name || 'Person'}</SheetTitle>
          <SheetDescription>They get their own link. Only Ruby reads these notes.</SheetDescription>
        </SheetHeader>
        {form && (
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
            <Field id="inv-name" label="Name" hint="Ruby greets them by first name.">
              <Input id="inv-name" value={form.name} maxLength={120} placeholder="e.g. Sam Lee" autoFocus={isNew}
                aria-describedby="inv-name-hint" onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field id="inv-context" label="About them" hint="Ruby reads this before saying hello. They never see it.">
              <Textarea id="inv-context" rows={3} maxLength={2000} value={form.context} aria-describedby="inv-context-hint"
                placeholder="Who they are, how you know them, what they've done with us" onChange={(e) => set({ context: e.target.value })} />
            </Field>
            <Field id="inv-extra" label="Extra questions" hint="Asked only to them. One per line.">
              <Textarea id="inv-extra" rows={3} value={form.extra_questions.join('\n')} aria-describedby="inv-extra-hint"
                placeholder="e.g. How do you send files to your caster?" onChange={(e) => set({ extra_questions: e.target.value.split('\n').slice(0, 10) })} />
            </Field>
            <Field id="inv-avoid" label="Avoid" hint="Topics Ruby should not bring up.">
              <Input id="inv-avoid" value={form.avoid} maxLength={1000} placeholder="e.g. Pricing" aria-describedby="inv-avoid-hint"
                onChange={(e) => set({ avoid: e.target.value })} />
            </Field>
            <Field id="inv-role" label="Role" hint="Optional. Company or job.">
              <Input id="inv-role" value={form.role} maxLength={200} aria-describedby="inv-role-hint" onChange={(e) => set({ role: e.target.value })} />
            </Field>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Link open</span>
              <Switch checked={form.status === 'active'} onCheckedChange={(on) => set({ status: on ? 'active' : 'paused' })} aria-label="Link open" />
            </label>
          </div>
        )}
        <SheetFooter className="flex-row items-center gap-3 border-t border-border px-6 py-4 sm:justify-between sm:space-x-0">
          {!isNew ? <Button variant="ghost" className="px-4 text-destructive hover:text-destructive" onClick={onRemove}>Remove</Button> : <span />}
          <div className="ml-auto flex gap-3">
            <Button variant="outline" className="w-24 px-4" onClick={onClose}>Cancel</Button>
            <Button className="w-24 px-4" onClick={() => form && onDone(form)}>Done</Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

interface Props {
  draft: SurveyCampaign;
  rows: SurveyCallRow[];
  /** Invite ids Ruby already has (their links work). */
  savedInvites: Set<string>;
  onChange: (next: SurveyCampaign) => void;
}

export function PeopleTab({ draft, rows, savedInvites, onChange }: Props) {
  const [editing, setEditing] = useState<SurveyInvite | null>(null);
  const { copied, copy } = useCopyLink();
  const isNew = !!editing && !draft.invites.some((i) => i.id === editing.id);
  const put = (invite: SurveyInvite) => {
    onChange({ ...draft, invites: isNew ? [...draft.invites, invite] : draft.invites.map((i) => (i.id === invite.id ? invite : i)) });
    setEditing(null);
  };
  const remove = () => {
    if (editing) onChange({ ...draft, invites: draft.invites.filter((i) => i.id !== editing.id) });
    setEditing(null);
  };
  const sheet = <PersonSheet invite={editing} isNew={isNew} onDone={put} onRemove={remove} onClose={() => setEditing(null)} />;

  if (draft.invites.length === 0) {
    return (
      <div className="space-y-4 py-16 text-center">
        <p className="text-muted-foreground">Add a person to give them their own link.</p>
        <Button className="px-6" onClick={() => setEditing(blankInvite())}><Plus className="mr-2 h-4 w-4" /> Add person</Button>
        {sheet}
      </div>
    );
  }

  const COLS = 'sm:grid sm:grid-cols-[minmax(0,1fr)_8rem_7rem_2.5rem] sm:items-center sm:gap-4';
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">Each person gets their own link.</p>
        <Button variant="outline" className="h-10 px-4" onClick={() => setEditing(blankInvite())}><Plus className="mr-2 h-4 w-4" /> Add person</Button>
      </div>
      <div role="table" aria-label="People">
        <div role="row" className={`hidden border-b border-border pb-2 text-sm text-muted-foreground ${COLS}`}>
          <span role="columnheader">Name</span><span role="columnheader">Status</span><span role="columnheader">Last call</span>
          <span role="columnheader" className="sr-only">Link</span>
        </div>
        {draft.invites.map((inv, n) => {
          const name = inv.name || `Person ${n + 1}`;
          const theirs = callsFor(rows, draft.id, inv.id);
          const status = inv.status === 'paused' ? 'Closed' : theirs.length ? 'Called' : 'Not started';
          const ready = savedInvites.has(inv.id);
          return (
            <div role="row" key={inv.id} className={`flex items-center gap-3 border-b border-border py-3 ${COLS}`}>
              <div role="cell" className="min-w-0 flex-1">
              <button
                type="button" aria-label={`Edit ${name}`} onClick={() => setEditing(inv)}
                className="-mx-2 w-[calc(100%+1rem)] min-w-0 rounded-md px-2 py-1 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="block truncate font-medium">{name}</span>
                <span className="block truncate text-sm text-muted-foreground">{inv.context || inv.role || 'Add a note about them'}</span>
                <span className="block text-sm text-muted-foreground sm:hidden">
                  {status}{theirs[0] ? ` · ${shortDate(theirs[0].startedAt)}` : ''}
                </span>
              </button>
              </div>
              <span role="cell" className="hidden text-sm sm:block">
                <span className={status === 'Called' ? '' : 'text-muted-foreground'}>{status}</span>
              </span>
              <span role="cell" className="hidden text-sm text-muted-foreground sm:block">{theirs[0] ? shortDate(theirs[0].startedAt) : '–'}</span>
              <span role="cell">
                <Button
                  variant="ghost" size="icon" className="h-10 w-10" disabled={!ready}
                  aria-label={copied === inv.token ? `Copied ${name}'s link` : `Copy ${name}'s link`}
                  title={ready ? 'Copy link' : 'Saves first'} onClick={() => void copy(inv.token, true)}
                >
                  {copied === inv.token ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </span>
            </div>
          );
        })}
      </div>
      {sheet}
    </div>
  );
}
