/**
 * Ruby surveys, its own admin section: campaigns on the left; an open campaign has Setup, People & links and
 * Calls. Campaigns are read and saved through the survey_admin workflow (Ruby keeps them); calls are the
 * survey_post_call runs, read with the admin's token. Address: ?c=<campaign>&tab=<tab>&call=<run>.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Loader2, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CallsTab } from '@/components/ruby-survey/CallsTab';
import { PeopleTab } from '@/components/ruby-survey/PeopleTab';
import { SetupTab } from '@/components/ruby-survey/SetupTab';
import { trackSurveyCampaignSaved } from '@/lib/posthog-events';
import { getLanguages, type CallLanguage } from '@/lib/ruby-call/sales-call-api';
import { listCampaigns, listSurveyCalls, saveCampaign } from '@/lib/ruby-survey-api';
import { blankCampaign, campaignProblems, forSave, type SurveyCampaign } from '@/lib/ruby-survey/campaign';
import { attribute } from '@/lib/ruby-survey/survey-calls';

const TABS = ['setup', 'people', 'calls'] as const;
type Tab = (typeof TABS)[number];
const same = (a: SurveyCampaign | null, b: SurveyCampaign | null) =>
  !!a && !!b && JSON.stringify({ ...forSave(a), updated_at: null }) === JSON.stringify({ ...forSave(b), updated_at: null });

export default function AdminRubySurveysPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const campaigns = useQuery({ queryKey: ['admin-ruby-surveys'], queryFn: listCampaigns });
  const calls = useQuery({ queryKey: ['admin-ruby-survey-calls'], queryFn: listSurveyCalls });
  const [languages, setLanguages] = useState<CallLanguage[]>([{ code: 'en', name: 'English' }]);
  const [draft, setDraft] = useState<SurveyCampaign | null>(null);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const openId = params.get('c');
  const tab: Tab = (TABS as readonly string[]).includes(params.get('tab') ?? '') ? params.get('tab') as Tab : 'setup';
  const list = useMemo(() => campaigns.data ?? [], [campaigns.data]);
  const stored = list.find((c) => c.id === openId) ?? null;
  const rows = useMemo(() => attribute(calls.data ?? [], list), [calls.data, list]);

  useEffect(() => { void getLanguages().then(setLanguages).catch(() => {}); }, []);
  // A campaign opened from the list starts as stored; a new one keeps its draft until saved.
  useEffect(() => {
    if (stored) setDraft((d) => (d?.id === stored.id ? d : stored));
    else if (!openId) setDraft(null);
  }, [stored, openId]);

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v === null ? p.delete(k) : p.set(k, v)));
    setParams(p);
  };
  const startNew = () => {
    const c = blankCampaign();
    setDraft(c);
    setSaving('idle');
    go({ c: c.id, tab: 'setup', call: null });
  };
  const edit = (next: SurveyCampaign) => { setDraft(next); setSaving('idle'); };

  const problems = draft ? campaignProblems(draft) : [];
  const dirty = !!draft && !same(draft, stored);
  const save = async () => {
    if (!draft || problems.length) return;
    setSaving('saving');
    try {
      const saved = await saveCampaign(draft);
      queryClient.setQueryData<SurveyCampaign[]>(['admin-ruby-surveys'], (old = []) =>
        [saved, ...old.filter((c) => c.id !== saved.id)]);
      trackSurveyCampaignSaved({ questions: saved.questions.length, invites: saved.invites.length, is_new: !stored });
      setDraft(saved);
      setSaving('saved');
    } catch {
      setSaving('error');
    }
  };

  const open = draft && draft.id === openId ? draft : null;
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-5xl flex-col gap-10 px-4 py-8 md:px-8 lg:flex-row">
      <aside className={`${open ? 'hidden lg:block' : ''} w-full shrink-0 space-y-4 lg:w-64`}>
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-3xl uppercase tracking-wide">Surveys</h1>
          <Button className="px-4" onClick={startNew}><Plus className="mr-2 h-4 w-4" /> New</Button>
        </div>
        {campaigns.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading</p>}
        {campaigns.isError && <p role="alert" className="text-sm text-destructive">Could not load.</p>}
        {campaigns.isSuccess && list.length === 0 && <p className="text-sm text-muted-foreground">No survey types yet.</p>}
        <nav aria-label="Surveys" className="space-y-2">
          {list.map((c) => (
            <button
              key={c.id} type="button" aria-current={c.id === openId ? 'page' : undefined}
              onClick={() => { setSaving('idle'); setDraft(c); go({ c: c.id, call: null }); }}
              className={`block w-full border px-4 py-3 text-left ${c.id === openId ? 'border-foreground bg-card' : 'border-border hover:bg-muted/50'}`}
            >
              <span className="block truncate font-medium">{c.name}</span>
              <span className="block text-xs text-muted-foreground">
                {c.status === 'paused' ? 'Closed' : `${c.invites.length} links`} · {rows.filter((r) => r.campaignId === c.id).length} calls
              </span>
            </button>
          ))}
        </nav>
      </aside>

      {open && (
        <section className="min-w-0 flex-1 space-y-6">
          <div className="flex flex-wrap items-center gap-4">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Back" onClick={() => go({ c: null, tab: null, call: null })}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <h2 className="min-w-0 flex-1 truncate text-2xl font-medium">{open.name || 'New survey type'}</h2>
            {saving === 'saved' && !dirty && <span className="flex items-center gap-1 text-sm text-muted-foreground"><Check className="h-4 w-4" /> Saved</span>}
            {saving === 'error' && <span role="alert" className="text-sm text-destructive">Not saved</span>}
            <Button className="w-28 px-4" disabled={!dirty || problems.length > 0 || saving === 'saving'} onClick={() => void save()}>
              {saving === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
            </Button>
          </div>
          {dirty && problems.length > 0 && <p className="text-sm text-muted-foreground">{problems.join(' · ')}</p>}
          <Tabs value={tab} onValueChange={(t) => go({ tab: t, call: null })}>
            <TabsList>
              <TabsTrigger value="setup" className="px-4">Setup</TabsTrigger>
              <TabsTrigger value="people" className="px-4">People & links</TabsTrigger>
              <TabsTrigger value="calls" className="px-4">Calls</TabsTrigger>
            </TabsList>
            <TabsContent value="setup" className="pt-6"><SetupTab draft={open} languages={languages} onChange={edit} /></TabsContent>
            <TabsContent value="people" className="pt-6"><PeopleTab draft={open} onChange={edit} saved={!!stored && !dirty} /></TabsContent>
            <TabsContent value="calls" className="pt-6">
              <CallsTab campaign={open} rows={rows} loading={calls.isLoading} failed={calls.isError}
                openCall={params.get('call')} onOpenCall={(id) => go({ call: id })} />
            </TabsContent>
          </Tabs>
        </section>
      )}
      {!open && (
        <div className="hidden flex-1 items-center justify-center text-sm text-muted-foreground lg:flex">Pick a survey type or make a new one.</div>
      )}
    </div>
  );
}
