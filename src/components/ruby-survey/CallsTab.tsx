/**
 * Calls: the list on the left, the open call on the right (summary, key points, team notes, answers, recording,
 * transcript). A free call (no questions) has no Answers section. Phones show one at a time.
 */
import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronDown, Loader2, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { CallAudio } from '@/components/sales/CallAudio';
import { recordingBlob } from '@/lib/ruby-call/admin-calls';
import type { SurveyCampaign } from '@/lib/ruby-survey/campaign';
import { callsFor, type SurveyCallRow } from '@/lib/ruby-survey/survey-calls';

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const clock = (s: number | null) => (s === null ? '–' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const who = (c: SurveyCallRow) => c.personName || c.accountEmail || 'Unknown';

function Recording({ call }: { call: SurveyCallRow }) {
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (!call.recording) return <p className="text-sm text-muted-foreground">No recording.</p>;
  const recording = call.recording;
  if (url) return <CallAudio autoPlay src={url} className="w-full" />;
  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" className="px-4" disabled={state === 'loading'} onClick={async () => {
        setState('loading');
        try {
          setUrl(URL.createObjectURL(await recordingBlob(recording)));
          setState('idle');
        } catch {
          setState('error');
        }
      }}>
        {state === 'loading' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Play recording
      </Button>
      {state === 'error' && <p role="alert" className="text-sm text-destructive">Could not load.</p>}
    </div>
  );
}

function Points({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={label} className="space-y-3">
      <h4 className="font-sans normal-case tracking-normal leading-tight text-sm font-medium">{label}</h4>
      <ul className="list-disc space-y-1.5 pl-5">
        {items.map((item, i) => <li key={i} className="leading-relaxed">{item}</li>)}
      </ul>
    </section>
  );
}

function CallView({ call, onBack }: { call: SurveyCallRow; onBack: () => void }) {
  return (
    <article aria-label={`Call with ${who(call)}`} className="space-y-8">
      <Button variant="ghost" size="sm" className="-ml-3 px-3 lg:hidden" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" /> Calls</Button>
      <header className="space-y-1">
        <h3 className="font-sans normal-case tracking-normal leading-tight text-lg font-semibold">{who(call)}</h3>
        <p className="text-sm text-muted-foreground">{when(call.startedAt)} · {clock(call.durationSeconds)}</p>
      </header>
      <section aria-label="Summary">
        <p className="leading-relaxed">{call.summary || (call.status === 'completed' ? 'No summary.' : 'Not read yet.')}</p>
      </section>
      <Points label="Key points" items={call.keyPoints} />
      <Points label="Notes for the team" items={call.teamNotes} />
      <Recording call={call} />
      {call.kind === 'survey' && (
        <section aria-label="Answers" className="space-y-5">
          <h4 className="font-sans normal-case tracking-normal leading-tight text-sm font-medium">Answers</h4>
          {call.answers.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
          <ol className="space-y-5">
            {call.answers.map((a) => (
              <li key={a.questionId} className="space-y-1">
                <p className="text-sm text-muted-foreground">{a.question || a.questionId}{a.status === 'partly' ? ' · Partly' : ''}</p>
                {a.status === 'not_asked' ? <p className="text-sm italic text-muted-foreground">Not asked</p>
                  : <p className="leading-relaxed">{a.answer || '–'}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      <Collapsible>
        <CollapsibleTrigger className="group flex items-center gap-2 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Transcript <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ol className="mt-4 space-y-3 border-l border-border pl-4">
            {call.turns.map((t, i) => (
              <li key={i} className="grid grid-cols-[3.5rem_1fr] gap-3 text-sm leading-relaxed">
                <span className="text-muted-foreground">{t.role === 'ruby' ? 'Ruby' : 'Them'}</span>
                <span className="min-w-0 break-words">{t.text}</span>
              </li>
            ))}
          </ol>
        </CollapsibleContent>
      </Collapsible>
    </article>
  );
}

interface Props {
  campaign: SurveyCampaign;
  rows: SurveyCallRow[];
  loading: boolean;
  failed: boolean;
  openCall: string | null;
  onOpenCall: (workflowId: string | null) => void;
}

export function CallsTab({ campaign, rows, loading, failed, openCall, onOpenCall }: Props) {
  const mine = callsFor(rows, campaign.id);
  if (loading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading</p>;
  if (failed) return <p role="alert" className="text-sm text-destructive">Calls could not load.</p>;
  if (mine.length === 0) return <p className="py-16 text-center text-muted-foreground">No calls yet. Share a link to get the first one.</p>;

  const picked = mine.find((r) => r.workflowId === openCall) ?? null;
  const shown = picked ?? mine[0]; // desktop always shows one
  return (
    <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <nav aria-label="Calls" className={`${picked ? 'hidden lg:block' : ''} lg:sticky lg:top-64 lg:self-start`}>
        <ul className="space-y-1">
          {mine.map((r) => {
            const on = r.workflowId === shown.workflowId;
            return (
              <li key={r.workflowId}>
                <button
                  type="button" aria-current={on ? 'true' : undefined} onClick={() => onOpenCall(r.workflowId)}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    on ? 'lg:bg-muted' : ''} hover:bg-muted/60`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{who(r)}</span>
                    <span className="block text-sm text-muted-foreground">{when(r.startedAt)}</span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{clock(r.durationSeconds)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className={`${picked ? '' : 'hidden lg:block'} min-w-0 lg:border-l lg:border-border lg:pl-8`}>
        <CallView key={shown.workflowId} call={shown} onBack={() => onOpenCall(null)} />
      </div>
    </div>
  );
}
