/**
 * A Ruby Studio call's setup: What she does, Personality, Abilities, then the optional questions (none = a free
 * conversation; with questions it runs as a survey). Questions are a plain numbered list in sections. Each question edits in place; its handle and
 * "…" menu show on hover or focus. Reorder by dragging the handle, by Arrow up / down on the handle, or from the menu.
 * Edits the draft only (the page autosaves).
 */
import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { GripVertical, MoreHorizontal, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  addQuestion, dropQuestion, groupsOf, MAX_QUESTIONS, moveToGroup, renumberGroups, stepQuestion, type SurveyCampaign, type SurveyQuestion,
} from '@/lib/ruby-survey/campaign';
import { AbilitiesSection } from './AbilitiesSection';
import { PlainText } from './PlainText';

/** Hidden until the row is hovered or focused; always shown on touch screens. */
const REVEAL = 'opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 max-sm:opacity-100';

interface Props {
  draft: SurveyCampaign;
  onChange: (next: SurveyCampaign) => void;
}

export function QuestionsTab({ draft, onChange }: Props) {
  const list = draft.questions;
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const setQuestions = (questions: SurveyQuestion[]) => onChange({ ...draft, questions });
  const full = list.length >= MAX_QUESTIONS;
  const sections = groupsOf(list);
  const lastGroup = list.reduce((m, q) => Math.max(m, q.group || 1), 0);

  const edit = (i: number, patch: Partial<SurveyQuestion>) => setQuestions(list.map((q, n) => (n === i ? { ...q, ...patch } : q)));
  const add = (group: number) => {
    if (full) return;
    const next = addQuestion(list, group);
    setFocusId(next.find((q) => !list.includes(q))?.id ?? null);
    setQuestions(next);
  };
  const addAfter = (i: number) => {
    if (full) return;
    const blank = addQuestion([], list[i].group)[0];
    const next = [...list];
    next.splice(i + 1, 0, blank);
    setFocusId(blank.id);
    setQuestions(next);
  };
  const remove = (i: number) => setQuestions(renumberGroups(list.filter((_, n) => n !== i)));
  const onHandleKey = (e: KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const next = stepQuestion(list, i, e.key === 'ArrowUp' ? -1 : 1);
    if (next !== list) setQuestions(next);
    const id = list[i].id;
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus());
  };
  const drop = (e: DragEvent, to: number) => {
    e.preventDefault();
    if (dragFrom !== null) setQuestions(dropQuestion(list, dragFrom, to));
    setDragFrom(null);
    setDragOver(null);
  };

  return (
    <div className="space-y-10">
      <div className="space-y-1">
        <p className="text-sm font-medium">What she does</p>
        <PlainText
          aria-label="What she does" value={draft.goal} maxLength={3000}
          placeholder="E.g. Help new users make their first CAD, step by step."
          className="-mx-2 text-base text-muted-foreground" onChange={(goal) => onChange({ ...draft, goal })}
        />
      </div>
      <div className="-mt-4 space-y-1">
        <p className="text-sm font-medium">Personality</p>
        <PlainText
          aria-label="Personality" value={draft.style ?? ''} maxLength={2000}
          placeholder="Warm, playful, short sentences. Optional."
          className="-mx-2 text-sm text-muted-foreground" onChange={(style) => onChange({ ...draft, style })}
        />
        <p className="text-xs text-muted-foreground">She follows these but never reads them out.</p>
      </div>
      <AbilitiesSection draft={draft} onChange={onChange} />

      <div className="space-y-1">
        <p className="text-sm font-medium">Questions</p>
        <p className="text-xs text-muted-foreground">Optional. None: a free conversation. Some: a survey.</p>
        {list.length === 0 && (
          <Button variant="ghost" size="sm" className="-ml-3 mt-2 px-3 text-muted-foreground hover:text-foreground" onClick={() => add(1)}>
            <Plus className="mr-2 h-4 w-4" /> Add question
          </Button>
        )}
      </div>

      {sections.map(({ group, items }, g) => (
        <section key={`${group}-${g}`} aria-label={`Section ${g + 1}`} className="space-y-2">
          <div className="flex items-center gap-4 pb-2">
            <h3 className="font-sans normal-case tracking-normal leading-tight text-sm font-medium text-muted-foreground">Section {g + 1}</h3>
            <div className="h-px flex-1 bg-border" />
          </div>
          <ol className="space-y-1">
            {items.map(({ q, index: i }) => (
              <li
                key={q.id} draggable={dragFrom === i}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', q.id); }}
                onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
                onDragOver={(e) => { if (dragFrom !== null) { e.preventDefault(); setDragOver(i); } }}
                onDrop={(e) => drop(e, i)}
                className={`group relative flex items-start gap-1 rounded-md ${dragFrom === i ? 'opacity-40' : ''} ${
                  dragOver === i && dragFrom !== i ? (dragFrom !== null && dragFrom < i ? 'shadow-[0_2px_0_hsl(var(--foreground))]' : 'shadow-[0_-2px_0_hsl(var(--foreground))]') : ''}`}
              >
                <button
                  type="button" data-handle={q.id} aria-label={`Move question ${i + 1}. Use arrow keys.`}
                  onPointerDown={() => setDragFrom(i)} onPointerUp={() => setDragFrom(null)} onKeyDown={(e) => onHandleKey(e, i)}
                  className={`${REVEAL} mt-1.5 hidden h-7 w-6 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex`}
                >
                  <GripVertical className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="mt-[0.4rem] w-6 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <PlainText
                    aria-label={`Question ${i + 1}`} value={q.text} maxLength={400} placeholder="Type a question"
                    autoFocus={focusId === q.id} onFocus={() => focusId === q.id && setFocusId(null)}
                    onChange={(text) => edit(i, { text })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addAfter(i); }
                      if (e.key === 'Backspace' && !q.text) { e.preventDefault(); remove(i); }
                    }}
                  />
                </div>
                {!q.must && <span className="mt-2 shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">Optional</span>}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`Options for question ${i + 1}`} className={`${REVEAL} h-8 w-8 shrink-0 data-[state=open]:opacity-100`}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onSelect={() => edit(i, { must: !q.must })}>{q.must ? 'Make optional' : 'Make must-ask'}</DropdownMenuItem>
                    <DropdownMenuItem disabled={stepQuestion(list, i, -1) === list} onSelect={() => setQuestions(stepQuestion(list, i, -1))}>Move up</DropdownMenuItem>
                    <DropdownMenuItem disabled={stepQuestion(list, i, 1) === list} onSelect={() => setQuestions(stepQuestion(list, i, 1))}>Move down</DropdownMenuItem>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>Move to section</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {sections.map((s, n) => (
                          <DropdownMenuItem key={s.group} disabled={s.group === q.group} onSelect={() => setQuestions(moveToGroup(list, i, s.group))}>
                            Section {n + 1}
                          </DropdownMenuItem>
                        ))}
                        <DropdownMenuItem onSelect={() => setQuestions(moveToGroup(list, i, lastGroup + 1))}>New section</DropdownMenuItem>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => remove(i)}>Delete</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ol>
          <Button variant="ghost" size="sm" className="ml-0 px-3 text-muted-foreground hover:text-foreground sm:ml-7" disabled={full} onClick={() => add(group)}>
            <Plus className="mr-2 h-4 w-4" /> Add question
          </Button>
        </section>
      ))}

      {list.length > 0 && (
        <div className="space-y-2">
          <Button variant="ghost" size="sm" className="-ml-3 px-3 text-muted-foreground hover:text-foreground" disabled={full} onClick={() => add(lastGroup + 1)}>
            <Plus className="mr-2 h-4 w-4" /> Section
          </Button>
          {full && <p className="text-sm text-muted-foreground">{MAX_QUESTIONS} questions is the most.</p>}
        </div>
      )}
    </div>
  );
}
