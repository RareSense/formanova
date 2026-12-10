/** People & links: the general link, and one link per person with what Ruby should know about them. */
import { useState } from 'react';
import { Check, Copy, Pencil, Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { trackSurveyLinkCopied } from '@/lib/posthog-events';
import { blankInvite, talkLink, type SurveyCampaign, type SurveyInvite } from '@/lib/ruby-survey/campaign';
import { FIELD, LABEL } from './SetupTab';

interface Props {
  draft: SurveyCampaign;
  onChange: (next: SurveyCampaign) => void;
  /** Whether the open campaign is saved as shown (a link works only once saved). */
  saved: boolean;
}

export function CopyLink({ token, personal, disabled }: { token: string; personal: boolean; disabled?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(talkLink(token));
      trackSurveyLinkCopied({ personal });
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* clipboard blocked: the link is still shown to copy by hand */
    }
  };
  return (
    <Button variant="outline" className="w-28 shrink-0 px-4" disabled={disabled} onClick={() => void copy()}>
      {done ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
      {done ? 'Copied' : 'Copy'}
    </Button>
  );
}

function InviteForm({ invite, onDone, onCancel }: { invite: SurveyInvite; onDone: (i: SurveyInvite) => void; onCancel: () => void }) {
  const [form, setForm] = useState(invite);
  const set = (patch: Partial<SurveyInvite>) => setForm({ ...form, ...patch });
  return (
    <div className="space-y-5 border border-border bg-card p-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className={FIELD}>
          <Label htmlFor="inv-name" className={LABEL}>Name (optional)</Label>
          <Input id="inv-name" value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className={FIELD}>
          <Label htmlFor="inv-role" className={LABEL}>Company / role</Label>
          <Input id="inv-role" value={form.role} maxLength={200} onChange={(e) => set({ role: e.target.value })} />
        </div>
      </div>
      <div className={FIELD}>
        <Label htmlFor="inv-context" className={LABEL}>Context</Label>
        <Textarea id="inv-context" rows={3} maxLength={2000} value={form.context} placeholder="How you know them"
          onChange={(e) => set({ context: e.target.value })} />
      </div>
      <div className={FIELD}>
        <Label htmlFor="inv-extra" className={LABEL}>Extra questions</Label>
        <Textarea id="inv-extra" rows={3} value={form.extra_questions.join('\n')} placeholder="One per line"
          onChange={(e) => set({ extra_questions: e.target.value.split('\n').slice(0, 10) })} />
      </div>
      <div className={FIELD}>
        <Label htmlFor="inv-avoid" className={LABEL}>Avoid</Label>
        <Input id="inv-avoid" value={form.avoid} maxLength={1000} onChange={(e) => set({ avoid: e.target.value })} />
      </div>
      <label className="flex items-center gap-3 text-sm">
        <Switch checked={form.status === 'active'} onCheckedChange={(on) => set({ status: on ? 'active' : 'paused' })} aria-label="Link open" />
        {form.status === 'active' ? 'Open' : 'Closed'}
      </label>
      <div className="flex gap-3">
        <Button variant="outline" className="w-28 px-4" onClick={onCancel}>Cancel</Button>
        <Button className="w-28 px-4" onClick={() => onDone(form)}>Done</Button>
      </div>
    </div>
  );
}

export function PeopleTab({ draft, onChange, saved }: Props) {
  const [editing, setEditing] = useState<SurveyInvite | null>(null);
  const put = (invite: SurveyInvite) => {
    const exists = draft.invites.some((i) => i.id === invite.id);
    onChange({ ...draft, invites: exists ? draft.invites.map((i) => (i.id === invite.id ? invite : i)) : [...draft.invites, invite] });
    setEditing(null);
  };

  return (
    <div className="max-w-3xl space-y-10">
      <section className="space-y-3">
        <p className={LABEL}>General link</p>
        <div className="flex items-center gap-3 border border-border bg-card p-4">
          <code className="min-w-0 flex-1 truncate text-sm">{talkLink(draft.link_token)}</code>
          <CopyLink token={draft.link_token} personal={false} disabled={!saved} />
        </div>
      </section>

      <section className="space-y-3">
        <p className={LABEL}>People</p>
        {!saved && <p className="text-sm text-muted-foreground">Save first, then copy links.</p>}
        {draft.invites.length === 0 && !editing && <p className="text-sm text-muted-foreground">No one yet.</p>}
        <ul className="space-y-3">
          {draft.invites.map((inv, n) => (editing?.id === inv.id ? (
            <li key={inv.id}><InviteForm invite={inv} onDone={put} onCancel={() => setEditing(null)} /></li>
          ) : (
            <li key={inv.id} className="flex items-center gap-3 border border-border bg-card p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{inv.name || `Person ${n + 1}`}</p>
                <p className="truncate text-sm text-muted-foreground">{inv.status === 'paused' ? 'Closed' : inv.role || ' '}</p>
              </div>
              <Button variant="ghost" size="icon" aria-label={`Edit ${inv.name || `Person ${n + 1}`}`} onClick={() => setEditing(inv)}>
                <Pencil className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" aria-label={`Remove ${inv.name || `Person ${n + 1}`}`}
                onClick={() => onChange({ ...draft, invites: draft.invites.filter((i) => i.id !== inv.id) })}>
                <X className="h-4 w-4" />
              </Button>
              <CopyLink token={inv.token} personal disabled={!saved} />
            </li>
          )))}
          {editing && !draft.invites.some((i) => i.id === editing.id) && (
            <li><InviteForm invite={editing} onDone={put} onCancel={() => setEditing(null)} /></li>
          )}
        </ul>
        {!editing && (
          <Button variant="outline" className="px-4" onClick={() => setEditing(blankInvite())}>
            <Plus className="mr-2 h-4 w-4" /> New link
          </Button>
        )}
      </section>
    </div>
  );
}
