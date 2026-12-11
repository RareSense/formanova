/**
 * Ruby Studio (was Ruby surveys; owner 2026-12-11), its own admin section: an app-style page with the call list in a left
 * sidebar and the open call on the right (header and tabs pinned, content scrolling under them). Tabs: Setup (value
 * "questions" so old addresses keep working), People, Calls. A survey is the kind of call that has questions.
 * Campaigns are read and saved through the survey_admin workflow (Ruby keeps them), saved automatically a moment
 * after each edit; calls are the survey_post_call runs, read with the admin's token.
 * Address: ?c=<campaign>&tab=<tab>&call=<run>.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CallsTab } from '@/components/ruby-survey/CallsTab';
import { PeopleTab } from '@/components/ruby-survey/PeopleTab';
import { QuestionsTab } from '@/components/ruby-survey/QuestionsTab';
import { SurveyHeader } from '@/components/ruby-survey/SurveyHeader';
import { SurveyList, SurveySwitcher } from '@/components/ruby-survey/SurveyList';
import { trackSurveyCampaignSaved } from '@/lib/posthog-events';
import { getLanguages, type CallLanguage } from '@/lib/ruby-call/sales-call-api';
import { listCampaigns, listSurveyCalls, saveCampaign } from '@/lib/ruby-survey-api';
import { blankCampaign, forSave, type SurveyCampaign } from '@/lib/ruby-survey/campaign';
import { attribute, callsFor } from '@/lib/ruby-survey/survey-calls';
import { useAutosave } from '@/lib/ruby-survey/useAutosave';

const TABS = ['questions', 'people', 'calls'] as const;
type Tab = (typeof TABS)[number];
const same = (a: SurveyCampaign | null, b: SurveyCampaign | null) =>
  !!a && !!b && JSON.stringify({ ...forSave(a), updated_at: null }) === JSON.stringify({ ...forSave(b), updated_at: null });
const TAB_CLASS = 'shrink-0 rounded-none border-b-2 border-transparent bg-transparent px-0 pb-3 pt-2 text-sm font-medium text-muted-foreground '
  + 'data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none';
/** One left edge and gutter for everything in the main area. */
const GUTTER = 'px-6';
const COLUMN = 'mx-0 max-w-[960px]';

export default function AdminRubySurveysPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const campaigns = useQuery({ queryKey: ['admin-ruby-surveys'], queryFn: listCampaigns });
  const calls = useQuery({ queryKey: ['admin-ruby-survey-calls'], queryFn: listSurveyCalls });
  const [languages, setLanguages] = useState<CallLanguage[]>([{ code: 'en', name: 'English' }]);
  const [draft, setDraft] = useState<SurveyCampaign | null>(null);
  const tracked = useRef(new Set<string>());
  const known = useRef<SurveyCampaign[]>([]);

  const openId = params.get('c');
  const rawTab = params.get('tab') === 'setup' ? 'questions' : params.get('tab'); // old addresses
  const tab: Tab = (TABS as readonly string[]).includes(rawTab ?? '') ? rawTab as Tab : 'questions';
  const list = useMemo(() => campaigns.data ?? [], [campaigns.data]);
  const stored = list.find((c) => c.id === openId) ?? null;
  const rows = useMemo(() => attribute(calls.data ?? [], list), [calls.data, list]);
  known.current = list;

  useEffect(() => { void getLanguages().then(setLanguages).catch(() => {}); }, []);
  // A campaign opened from the list starts as stored; a new one keeps its draft until saved.
  useEffect(() => {
    if (stored) setDraft((d) => (d?.id === stored.id ? d : stored));
    else if (!openId) setDraft(null);
  }, [stored, openId]);

  const persist = useCallback(async (c: SurveyCampaign) => {
    const isNew = !known.current.some((x) => x.id === c.id);
    const saved = await saveCampaign(c);
    queryClient.setQueryData<SurveyCampaign[]>(['admin-ruby-surveys'], (old = []) =>
      old.some((x) => x.id === saved.id) ? old.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...old]);
    if (!tracked.current.has(saved.id)) { // once per call per visit, not on every autosave
      tracked.current.add(saved.id);
      trackSurveyCampaignSaved({ questions: saved.questions.length, invites: saved.invites.length, is_new: isNew });
    }
    // Keep what is being typed; take only Ruby's stamp.
    setDraft((d) => (d && d.id === saved.id ? { ...d, updated_at: saved.updated_at } : d));
  }, [queryClient]);

  const dirty = !!draft && !same(draft, stored);
  const autosave = useAutosave(draft, dirty, persist);

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v === null ? p.delete(k) : p.set(k, v)));
    setParams(p);
  };
  const pick = (c: SurveyCampaign) => { void autosave.flush(); setDraft(c); go({ c: c.id, call: null }); };
  const startNew = () => {
    void autosave.flush();
    const c = blankCampaign();
    setDraft(c);
    go({ c: c.id, tab: 'questions', call: null });
  };

  const open = draft && draft.id === openId ? draft : null;
  const callCount = (id: string) => rows.filter((r) => r.campaignId === id).length;
  const listProps = { list, callCount, openId, loading: campaigns.isLoading, failed: campaigns.isError, onPick: pick, onNew: startNew };

  return (
    <div className="flex min-h-[calc(100dvh-5rem)]">
      <aside className="hidden w-[260px] shrink-0 border-r border-border lg:block">
        <div className="sticky top-20 max-h-[calc(100dvh-5rem)] overflow-y-auto px-3 py-6"><SurveyList {...listProps} /></div>
      </aside>

      <div className="min-w-0 flex-1">
        {!open && (
          <>
            <div className={`${GUTTER} py-6 lg:hidden`}><SurveyList {...listProps} /></div>
            <div className="hidden min-h-[60vh] flex-col items-center justify-center gap-4 text-center lg:flex">
              <p className="text-muted-foreground">Pick a call, or make a new one.</p>
              <Button className="px-6" onClick={startNew}><Plus className="mr-2 h-4 w-4" /> New call</Button>
            </div>
          </>
        )}

        {open && (
          <Tabs value={tab} onValueChange={(t) => go({ tab: t, call: null })}>
            <div className={`z-20 border-b border-border bg-background lg:sticky lg:top-20 ${GUTTER}`}>
              <div className={COLUMN}>
                <div className="pt-4 lg:hidden"><SurveySwitcher list={list} openId={openId} onPick={pick} onNew={startNew} /></div>
                <div className="pb-4 pt-6">
                  <SurveyHeader
                    draft={open} languages={languages} onChange={setDraft}
                    people={open.invites.length} calls={callsFor(rows, open.id).length} linkReady={!!stored}
                    save={{ state: autosave.state, problems: autosave.problems, retry: () => void autosave.flush() }}
                  />
                </div>
                <div className="-mx-6 overflow-x-auto px-6">
                  <TabsList className="h-auto justify-start gap-8 rounded-none bg-transparent p-0">
                    <TabsTrigger value="questions" className={TAB_CLASS}>Setup</TabsTrigger>
                    <TabsTrigger value="people" className={TAB_CLASS}>People <Count n={open.invites.length} /></TabsTrigger>
                    <TabsTrigger value="calls" className={TAB_CLASS}>Calls <Count n={callsFor(rows, open.id).length} /></TabsTrigger>
                  </TabsList>
                </div>
              </div>
            </div>
            <div className={`${GUTTER} pb-16 pt-8`}>
              <div className={COLUMN}>
                <TabsContent value="questions" className="mt-0"><QuestionsTab draft={open} onChange={setDraft} /></TabsContent>
                <TabsContent value="people" className="mt-0">
                  <PeopleTab draft={open} rows={rows} onChange={setDraft} savedInvites={new Set((stored?.invites ?? []).map((i) => i.id))} />
                </TabsContent>
                <TabsContent value="calls" className="mt-0">
                  <CallsTab campaign={open} rows={rows} loading={calls.isLoading} failed={calls.isError}
                    openCall={params.get('call')} onOpenCall={(id) => go({ call: id })} />
                </TabsContent>
              </div>
            </div>
          </Tabs>
        )}
      </div>
    </div>
  );
}

const Count = ({ n }: { n: number }) => <span className="ml-1.5 tabular-nums text-muted-foreground">{n}</span>;
