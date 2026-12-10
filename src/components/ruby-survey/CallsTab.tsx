/** Calls: pick a person (or the general link), pick a call, read the summary, answers and words, play it. */
import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { CallAudio } from '@/components/sales/CallAudio';
import { recordingBlob } from '@/lib/ruby-call/admin-calls';
import type { SurveyCampaign } from '@/lib/ruby-survey/campaign';
import { callsFor, type SurveyCallRow } from '@/lib/ruby-survey/survey-calls';
import { LABEL } from './SetupTab';

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};
const clock = (s: number | null) => (s === null ? '-' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const STATUS_WORD = { answered: 'Answered', partly: 'Partly', not_asked: 'Not asked' } as const;

function Recording({ call }: { call: SurveyCallRow }) {
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (!call.recording) return <p className="text-sm text-muted-foreground">No recording.</p>;
  const recording = call.recording;
  if (url) return <CallAudio autoPlay src={url} className="w-full" />;
  return (
    <div className="flex items-center gap-3">
      <Button className="w-28 px-4" disabled={state === 'loading'} onClick={async () => {
        setState('loading');
        try {
          setUrl(URL.createObjectURL(await recordingBlob(recording)));
          setState('idle');
        } catch {
          setState('error');
        }
      }}>
        {state === 'loading' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Play
      </Button>
      {state === 'error' && <p role="alert" className="text-sm text-destructive">Could not load.</p>}
    </div>
  );
}

function CallView({ call, onBack }: { call: SurveyCallRow; onBack: () => void }) {
  return (
    <div className="max-w-3xl space-y-8">
      <Button variant="ghost" className="px-4" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" /> Calls</Button>
      <div className="space-y-1">
        <p className="text-lg font-medium">{call.personName || call.accountEmail || 'Unknown'}</p>
        <p className="text-sm text-muted-foreground">{when(call.startedAt)} · {clock(call.durationSeconds)}</p>
      </div>
      <section className="space-y-3"><p className={LABEL}>Recording</p><Recording call={call} /></section>
      <section className="space-y-3">
        <p className={LABEL}>Summary</p>
        <p className="text-sm leading-relaxed">{call.summary || (call.status === 'completed' ? 'None.' : 'Not read yet.')}</p>
      </section>
      <section className="space-y-3">
        <p className={LABEL}>Answers</p>
        {call.answers.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        <ul className="space-y-3">
          {call.answers.map((a) => (
            <li key={a.questionId} className="space-y-2 border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-4">
                <p className="min-w-0 text-sm font-medium">{a.question || a.questionId}</p>
                <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{STATUS_WORD[a.status]}</span>
              </div>
              {a.answer && <p className="text-sm leading-relaxed text-muted-foreground">{a.answer}</p>}
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3">
        <p className={LABEL}>Words</p>
        <ol className="space-y-3">
          {call.turns.map((t, i) => (
            <li key={i} className="grid grid-cols-[4rem_1fr] gap-3 text-sm leading-relaxed">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{t.role === 'ruby' ? 'Ruby' : 'Them'}</span>
              <span className="min-w-0 break-words">{t.text}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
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
  const [who, setWho] = useState<string | 'general' | 'all'>('all');
  const mine = callsFor(rows, campaign.id);
  const open = mine.find((r) => r.workflowId === openCall);
  if (open) return <CallView call={open} onBack={() => onOpenCall(null)} />;
  if (loading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading</p>;
  if (failed) return <p role="alert" className="text-sm text-destructive">Calls could not load.</p>;

  const people: { id: string; label: string }[] = [
    { id: 'all', label: 'All' }, { id: 'general', label: 'General link' },
    ...campaign.invites.map((i, n) => ({ id: i.id, label: i.name || `Person ${n + 1}` })),
  ];
  const shown = who === 'all' ? mine : callsFor(rows, campaign.id, who);
  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Person">
        {people.map((p) => {
          const n = p.id === 'all' ? mine.length : callsFor(rows, campaign.id, p.id).length;
          return (
            <Button key={p.id} variant={who === p.id ? 'default' : 'outline'} size="sm" className="max-w-[14rem] px-4" aria-pressed={who === p.id}
              onClick={() => setWho(p.id)}>
              <span className="truncate">{p.label}</span><span className="ml-2 opacity-60">{n}</span>
            </Button>
          );
        })}
      </div>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">No calls yet.</p> : (
        <ul className="divide-y divide-border border border-border bg-card">
          {shown.map((r) => (
            <li key={r.workflowId}>
              <button type="button" className="flex w-full items-center gap-4 px-4 py-4 text-left hover:bg-muted/50" onClick={() => onOpenCall(r.workflowId)}>
                <span className="min-w-0 flex-1 truncate font-medium">{r.personName || r.accountEmail || 'Unknown'}</span>
                <span className="hidden shrink-0 text-sm text-muted-foreground sm:inline">{when(r.startedAt)}</span>
                <span className="w-12 shrink-0 text-right font-mono text-xs text-muted-foreground">{clock(r.durationSeconds)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
