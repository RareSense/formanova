/** Setup: what the call is for, the questions in order, language and length. Edits the page's draft only. */
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { RubyLanguageSelect } from '@/components/sales/RubyCallParts';
import type { CallLanguage } from '@/lib/ruby-call/sales-call-api';
import {
  blankQuestion, MAX_MINUTES, MAX_QUESTIONS, MIN_MINUTES, moveQuestion, type SurveyCampaign, type SurveyQuestion,
} from '@/lib/ruby-survey/campaign';

export const FIELD = 'space-y-2';
export const LABEL = 'font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground';

interface Props {
  draft: SurveyCampaign;
  languages: CallLanguage[];
  onChange: (next: SurveyCampaign) => void;
}

export function SetupTab({ draft, languages, onChange }: Props) {
  const set = (patch: Partial<SurveyCampaign>) => onChange({ ...draft, ...patch });
  const setQuestions = (questions: SurveyQuestion[]) => set({ questions });
  const editQuestion = (i: number, patch: Partial<SurveyQuestion>) =>
    setQuestions(draft.questions.map((q, n) => (n === i ? { ...q, ...patch } : q)));

  return (
    <div className="max-w-2xl space-y-8">
      <div className={FIELD}>
        <Label htmlFor="survey-name" className={LABEL}>Name</Label>
        <Input id="survey-name" value={draft.name} maxLength={120} placeholder="Jewellers Q4" onChange={(e) => set({ name: e.target.value })} />
      </div>

      <div className={FIELD}>
        <Label htmlFor="survey-goal" className={LABEL}>Goal</Label>
        <Textarea
          id="survey-goal" rows={4} maxLength={3000} value={draft.goal}
          placeholder="What do you want to learn?" onChange={(e) => set({ goal: e.target.value })}
        />
      </div>

      <div className="space-y-3">
        <p className={LABEL}>Questions</p>
        {draft.questions.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
        <ol className="space-y-3">
          {draft.questions.map((q, i) => (
            <li key={q.id} className="flex items-start gap-3 border border-border bg-card p-3">
              <span className="mt-2.5 w-5 shrink-0 text-right font-mono text-xs text-muted-foreground">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-3">
                <Input
                  aria-label={`Question ${i + 1}`} value={q.text} maxLength={400} placeholder="Ask about a real past event"
                  onChange={(e) => editQuestion(i, { text: e.target.value })}
                />
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Switch checked={q.must} onCheckedChange={(must) => editQuestion(i, { must })} aria-label={`Must ask ${i + 1}`} />
                  {q.must ? 'Must ask' : 'Optional'}
                </label>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" size="icon" aria-label="Move up" disabled={i === 0} onClick={() => setQuestions(moveQuestion(draft.questions, i, -1))}>
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="Move down" disabled={i === draft.questions.length - 1}
                  onClick={() => setQuestions(moveQuestion(draft.questions, i, 1))}>
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label="Remove" onClick={() => setQuestions(draft.questions.filter((_, n) => n !== i))}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ol>
        <Button variant="outline" className="px-4" disabled={draft.questions.length >= MAX_QUESTIONS}
          onClick={() => setQuestions([...draft.questions, blankQuestion()])}>
          <Plus className="mr-2 h-4 w-4" /> Add question
        </Button>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div className={FIELD}>
          <Label htmlFor="ruby-language" className={LABEL}>Language</Label>
          <RubyLanguageSelect languages={languages} value={draft.language} onChange={(language) => set({ language })} className="h-10" />
        </div>
        <div className={FIELD}>
          <Label htmlFor="survey-minutes" className={LABEL}>Minutes</Label>
          <Input
            id="survey-minutes" type="number" min={MIN_MINUTES} max={MAX_MINUTES} value={draft.max_minutes}
            onChange={(e) => set({ max_minutes: Math.round(Number(e.target.value)) || 0 })}
          />
        </div>
      </div>

      <label className="flex items-center gap-3 text-sm">
        <Switch checked={draft.status === 'active'} onCheckedChange={(on) => set({ status: on ? 'active' : 'paused' })} aria-label="Links on" />
        {draft.status === 'active' ? 'Links on' : 'Paused'}
      </label>
    </div>
  );
}
