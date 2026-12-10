/**
 * Improve My CAD, as a call with Ruby. It opens at once on the sales call card
 * (orb, language, captions, call buttons); Ruby says what the call is for and
 * asks before the 3D view opens: nothing opens by itself (owner 2026-12-10).
 * Then: the piece, the drawing tools and their inputs beside it. The tools are greyed while the piece turns; when it stops the screen holds
 * that view by itself and the user just draws on it (no button for that). While
 * there are unsaved marks the piece does not turn. "My request", pictures,
 * "My changes" and the send step open only when Ruby opens them (or the typed
 * guide, when Ruby cannot answer), and the user can close each one.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCadBreakpoint, useCadCanHover } from '@/hooks/use-cad-breakpoint';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { newId } from '@/lib/fix-my-cad/id';
import { guideLine, guideReduce, initialGuide, type GuideEvent } from '@/lib/fix-my-cad/guide';
import { MARK_COLOURS, type Mark, type Size } from '@/lib/fix-my-cad/marks';
import type { ActionResult, ScreenAction } from '@/lib/fix-my-cad/fix-tools';
import { composePicture, fileToPicture } from '@/lib/fix-my-cad/pictures';
import { TO_SINGULAR } from '@/lib/jewelry-utils';
import {
  trackFixCadChangeAdded, trackFixCadChangeDeclined, trackFixCadClosed,
  trackFixCadOpened, trackFixCadPictureAdded, trackFixCadSendClicked,
} from '@/lib/posthog-events';
import { ChangesSheet } from './ChangeSheets';
import { EndSubmitPopup, SubmitCard } from './SubmitCard';
import { changesLabel, useFixSubmit, type FixSend } from './useFixSubmit';
import { FixStage, type FixStageHandle, type Still } from './FixStage';
import { FixChat } from './FixChat';
import { InputsColumn } from './InputsColumn';
import { metalLookFor } from './metal-look';
import { FIELD_LABEL, applyEdit, editLine, removeChange, type EditField } from '@/lib/fix-my-cad/request-edit';
import { RUBY_DESK_FRAME } from '@/components/sales/RubyCallParts';
import { mergeThreads, type ChatMessage } from '@/lib/fix-my-cad/chat';
import { useCallLanguages } from '@/lib/ruby-call/call-languages';
import bundledLanguages from '@/lib/ruby-call/languages.json';
import { clearedDraft, type FixChange } from '@/lib/fix-my-cad/storage';
import type { Annotation } from './AnnotationBubble';
import { MarkSurface, type SurfaceTool } from './MarkSurface';
import { MarkTools } from './MarkTools';
import { RequestSheet, type FixInputs } from './RequestSheet';
import { useFixDraft } from './useFixDraft';
import { useFixVoice, type FixVoice } from './useFixVoice';

export interface FixScreenProps {
  userId: string;
  assetId: string;
  /** Null while the version is still being found: the call card shows at once regardless. */
  glbUrl: string | null;
  /** e.g. "V2" */
  versionName: string;
  jewelryType: string | null | undefined;
  facts: RequestFacts;
  inputs: FixInputs;
  onSpecSheet?: () => void;
  onClose: () => void;
  /** The live Ruby call; without it the screen is the typed guide only. */
  voice?: FixVoice;
  /** Sending, when its build flag is on. Without it "Submit my changes" says it is not available. */
  send?: FixSend;
}

export type { FixSend };

const LANGUAGES = bundledLanguages.map((l) => ({ code: l.code, name: l.name }));
/** Her last line asks about the 3D view: the screen offers a Yes button too. */
const ASKS_VIEW = /\b3\s?-?d\b[^?]*\?/i;
const TYPED_ONLY = 'No call';
/** Only a problem with saving is worth a line under the call; "saved" lives in My changes. */
const SAVE_PROBLEM = /^Not saved/;

interface Marking {
  url: string;
  size?: Size;
  source: 'view' | 'photo';
  /** Held while the piece was still turning (Ruby's hold): the settled view replaces it until the first mark. */
  early?: boolean;
}

export function FixScreen(props: FixScreenProps) {
  const phone = useCadBreakpoint() === 'phone';
  const touch = !useCadCanHover() || phone;
  const { draft, loaded, status, update } = useFixDraft(props.userId, props.assetId);
  const [guide, setGuide] = useState(initialGuide);
  const [marking, setMarking] = useState<Marking | null>(null);
  /** Every state the marks have been in, so Undo also brings back an erased one. */
  const [history, setHistory] = useState<Mark[][]>([[]]);
  const [tool, setTool] = useState<SurfaceTool>('circle');
  const [colour, setColour] = useState<string>(MARK_COLOURS[0].value);
  const [thick, setThick] = useState(false);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState<'request' | 'changes' | 'send' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  /** The view the screen holds once the piece has stopped turning; null while it turns. */
  const [still, setStill] = useState<Still | null>(null);
  /** A metal picked in the line editor and not saved yet: the piece shows it. */
  const [pickedMetal, setPickedMetal] = useState<string | null>(null);
  /** True only after the improve really started: nothing else may say "sent". */
  const [sent, setSent] = useState(false);
  const stage = useRef<FixStageHandle>(null);
  const source = useRef<string | null>(null);
  const onReady = useRef(() => setReady(true)).current;
  const marks = history[history.length - 1];

  const openedAt = useRef(Date.now());
  const category = useRef(TO_SINGULAR[props.jewelryType ?? ''] ?? props.jewelryType ?? 'unknown');
  useEffect(() => { trackFixCadOpened({ category: category.current }); }, []);

  // The page behind must not scroll while someone is drawing with a finger.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, []);

  const startMarking = (next: Marking | null) => {
    setMarking(next);
    if (!next) setMore(false);
    setHistory([[]]);
    source.current = next?.source === 'view' ? next.url : null;
  };

  const addChange = async (text: string) => {
    const drawn = marking && marks.length ? { marks, from: source.current, kind: marking.source } : null;
    const picture = drawn?.from ? await composePicture(drawn.from, drawn.marks) : null;
    trackFixCadChangeAdded({ source: drawn?.kind ?? 'words', marks: drawn?.marks.length ?? 0 });
    update((d) => ({
      ...d,
      changes: [...d.changes, {
        id: newId(), text, picture, marks: drawn?.marks ?? [], source: drawn?.kind ?? 'words', at: Date.now(),
      }],
    }));
  };

  const undo = () => {
    if (history.length < 2) return;
    setHistory(history.slice(0, -1));
    if (!history[history.length - 2].length) setGuide((g) => guideReduce(g, { type: 'unmarked' }).state);
  };

  /** Draws on the view the screen holds (Ruby can ask for it while it turns). False with unsaved marks or while loading. */
  const holdView = () => {
    if (marking && marks.length) return false;
    const shot = ready ? still ?? stage.current?.snapshot() : null;
    if (!shot) return false;
    startMarking({ url: shot.src, size: shot.size, source: 'view', early: !still });
    return true;
  };
  /** The stage's word on motion. A view held mid-turn is swapped for the settled one while nothing is drawn on it. */
  const onMotion = (next: Still | null) => {
    setStill(next);
    if (next && marking?.early && !marks.length) startMarking({ url: next.src, size: next.size, source: 'view' });
  };
  /** A tap on a tool: draws with it on the held view. Greyed (never called) while the piece turns. */
  const pickTool = (next: SurfaceTool) => {
    setTool(next);
    if (!marking) holdView();
  };
  const openPicture = (url: string) => {
    startMarking({ url, source: 'photo' });
    setGuide((g) => guideReduce(g, { type: 'photo' }).state);
  };

  /** What the user typed to the scripted guide, kept in the chat like any message. */
  const [guideSaid, setGuideSaid] = useState<ChatMessage[]>([]);
  const toGuide = (text: string) => {
    setGuideSaid((list) => [...list, { id: `guide-${list.length}`, from: 'user', text, at: Date.now() }]);
    tell({ type: 'typed', text });
  };

  /** The 3D side (piece, tools, their inputs). Closed at first: Ruby asks; without a call it is open. */
  const [viewOpen, setViewOpen] = useState(!props.voice);
  const [captionsOn, setCaptionsOn] = useState(true);
  const { languages, language, setLanguage } = useCallLanguages(Boolean(props.voice), LANGUAGES);
  /** A marked picture shown big, and the last one deleted (for Undo). */
  const [big, setBig] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<{ change: FixChange; index: number; n: number } | null>(null);
  /** The submit card in the chat, and when it was opened (its place in the thread); null = not shown. */
  const [submitAt, setSubmitAt] = useState<number | null>(null);
  /** The end-of-call popup (End, X or her goodbye with unsent changes); asked once. */
  const [ending, setEnding] = useState(false);
  const asked = useRef(false);
  const draftSaved = loaded && (status === null || /are saved/.test(status));

  /** Ruby's screen actions; set further down, once every helper it uses exists. */
  const doAction = useRef<(action: ScreenAction, number: number | null) => ActionResult>(() => ({ ok: false, error: 'Not ready.' }));

  /** The words Ruby could not answer; the scripted guide takes them. */
  const [unanswered, setUnanswered] = useState<string | null>(null);
  const ruby = useFixVoice({
    voice: props.voice,
    userId: props.userId,
    assetId: props.assetId,
    scripted: setUnanswered,
    facts: props.facts,
    versionName: props.versionName,
    photos: props.inputs.photos,
    loaded: loaded && props.inputs.status !== 'loading',
    draft,
    marking: Boolean(marking),
    markCount: marks.length,
    more,
    // The submit step is the chat card, not a panel; Ruby still reads it as the open 'send' step.
    sheet: sheet ?? (submitAt !== null && !sent ? 'send' : null),
    sendAvailable: Boolean(props.send?.improvable),
    sent,
    setSheet: (next) => (next === 'send' ? openSubmit() : setSheet(next)),
    setMore,
    setTool,
    setThick,
    language,
    viewOpen,
    openView: () => setViewOpen(true),
    captionsOn,
    setCaptions: setCaptionsOn,
    draftSaved,
    screenAction: (action, number) => doAction.current(action, number),
    setLanguage: (code) => {
      if (!languages.some((l) => l.code === code)) return { ok: false, error: 'Not a language on the list.' };
      setLanguage(code);
      return { ok: true };
    },
    pieceReady: ready,
    still: Boolean(still),
    holdView,
    showLive: () => { startMarking(null); setGuide(initialGuide); },
    openPicture,
    turnView: (view) => stage.current?.showView(view) ?? false,
    add: (text) => { void addChange(text); },
    applyEdit: (field, value) => saveEdit(field, value),
  });

  /** The submit card, at the end of the chat. Ruby's open_send_confirm and the typed guide's button both open it. */
  function openSubmit() {
    setSubmitAt((at) => at ?? Date.now());
  }
  const submit = useFixSubmit({
    assetId: props.assetId,
    draft,
    originalWords: props.facts.words,
    send: props.send,
    sent,
    sessionId: ruby.sessionId,
    onSent: () => {
      setSent(true);
      openSubmit();
      // Submitted: nothing is left unsent, so the CAD's button no longer says Draft.
      update(clearedDraft);
    },
  });
  /** The cost the card shows: the live price, never typed in (with sending off, the price Ruby was given). */
  const cost = props.send?.priceCredits ?? (props.voice?.ready ? props.voice.priceCredits : null);
  const notNow = () => {
    setSubmitAt(null);
    submit.clearProblem();
    ruby.tell('The user tapped Not now on the submit card. Nothing was sent or charged. Their changes stay saved as a draft.');
  };

  /** One request line changed (their Save or their Yes on Ruby's card): kept, listed once, told to Ruby. */
  function saveEdit(field: EditField, value: string) {
    update((d) => applyEdit(d, field, value, props.facts));
    const was = props.facts[field];
    ruby.noteEdit(value === was ? `${FIELD_LABEL[field]} is back to what they first asked` : editLine(field, was, value));
  }
  // The piece shows the metal being picked, then Ruby's pending one, then the accepted one; none = as made.
  const proposed = ruby.proposedEdit?.field === 'metal' ? ruby.proposedEdit.value : null;
  const metalLook = metalLookFor(pickedMetal ?? proposed ?? draft.edits.metal ?? null);

  /** Applies the guide's answer to a button, a typed message or a new mark. */
  const tell = (event: GuideEvent) => {
    setNotice(null);
    if (event.type === 'choose' && event.id === 'no') trackFixCadChangeDeclined();
    const { state, effects } = guideReduce(guide, event);
    for (const effect of effects) {
      if (effect.type === 'showLive') {
        startMarking(null);
      } else if (effect.type === 'openPictures') {
        setSheet('request');
      } else if (effect.type === 'openChanges') {
        if (draft.changes.length) setSheet('changes');
      } else if (effect.type === 'undo') {
        undo();
        return;
      } else {
        void addChange(effect.text);
      }
    }
    setGuide(state);
  };

  useEffect(() => {
    if (unanswered === null) return;
    setUnanswered(null);
    tell({ type: 'typed', text: unanswered });
  });

  const addMark = (mark: Mark) => {
    setHistory((h) => [...h, [...h[h.length - 1], mark]]);
    if (!ruby.active) tell({ type: 'marked' });
  };
  const eraseMark = (id: string) => {
    const left = marks.filter((m) => m.id !== id);
    setHistory((h) => [...h, left]);
    if (!left.length && !ruby.active) tell({ type: 'unmarked' });
  };

  const addFiles = async (files: File[]) => {
    const added: string[] = [];
    for (const file of files) {
      const src = await fileToPicture(file);
      if (src) added.push(src);
    }
    if (files.length && added.length < files.length) setNotice('That file is not a picture we can open.');
    if (!added.length) return;
    trackFixCadPictureAdded({ count: added.length });
    update((d) => ({ ...d, pictures: [...d.pictures, ...added.map((src) => ({ id: newId(), src, note: '' }))] }));
    setSheet('request');
  };

  const paste = useRef(addFiles);
  paste.current = addFiles;
  useEffect(() => {
    // Not before the stored draft is in, or the paste would replace it.
    if (!loaded) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      void paste.current(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [loaded]);

  const count = draft.changes.length;
  /** Changes not submitted: ending asks once, in the popup. */
  const unsent = !sent && count > 0;
  const close = () => setSheet(null);
  const left = useRef(false);
  const leave = () => {
    if (left.current) return;
    left.current = true;
    trackFixCadClosed({ changes: count, seconds: Math.round((Date.now() - openedAt.current) / 1000) });
    props.onClose();
  };

  const callStatus = ruby.call.status;
  // Anything Ruby (or the user) opens on the piece's side opens the 3D view with it.
  const showing = Boolean(sheet || marking);
  useEffect(() => { if (showing) setViewOpen(true); }, [showing]);
  const intro = !viewOpen;
  const chat = guideSaid.length ? mergeThreads(ruby.messages, guideSaid) : ruby.messages;
  const lastRuby = [...ruby.messages].reverse().find((m) => m.from === 'ruby');
  // Her Yes button: when she asked about the 3D view, or when no call is going (nobody to ask).
  const offerView = intro && (ASKS_VIEW.test(lastRuby?.text ?? '') || callStatus === 'failed' || callStatus === 'ended');

  /** With unsent changes, ending asks first (once): the popup. True when it is up. */
  const askFirst = () => {
    if (!unsent || asked.current) return false;
    if (!ending) {
      setEnding(true);
      ruby.tell(`The user is ending the call with ${changesLabel(count)} not submitted. A popup asks them to submit (Revise) or not (No thanks). Do not ask again; wait for their tap.`);
    }
    return true;
  };
  /** Back / X: the popup first when changes are unsent. */
  const exit = () => { if (!askFirst()) leave(); };
  /** The popup was answered: never asked again, and the screen closes (the changes stay as a Draft unless submitted). */
  const answered = () => {
    asked.current = true;
    setEnding(false);
    if (callStatus === 'live') ruby.call.end();
    leave();
  };

  // The call ended after it was answered (End, or Ruby's goodbye): the screen closes with it, back to the CAD page.
  const wasLive = useRef(false);
  useEffect(() => {
    if (callStatus === 'live') wasLive.current = true;
    if (callStatus === 'ended' && wasLive.current && !left.current && !askFirst()) leave();
  });
  /** End: with changes not submitted, the popup comes first; otherwise the call ends. */
  const endCall = () => {
    if (askFirst()) return;
    ruby.call.end();
  };

  const pickLanguage = (code: string) => {
    setLanguage(code);
    const name = languages.find((l) => l.code === code)?.name ?? code;
    ruby.tell(`The user picked ${name} as the call language. Speak ${name} from now on.`);
  };

  const annotations: Annotation[] = draft.changes.flatMap((c, i) => (c.picture
    ? [{ id: c.id, n: i + 1, picture: c.picture, text: c.text, note: c.note ?? '', at: c.at ?? 0 }]
    : []));
  const comment = (id: string, note: string) => update((d) => ({ ...d, changes: d.changes.map((c) => (c.id === id ? { ...c, note } : c)) }));
  const commentDone = (id: string) => {
    const at = draft.changes.findIndex((c) => c.id === id);
    const note = draft.changes[at]?.note?.trim();
    if (note) ruby.tell(`The user wrote a comment on marked picture ${at + 1}: "${note}".`);
  };
  const deleteAnnotation = (id: string) => {
    const index = draft.changes.findIndex((c) => c.id === id);
    if (index < 0) return;
    setDeleted({ change: draft.changes[index], index, n: index + 1 });
    if (big === id) setBig(null);
    update((d) => removeChange(d, id));
  };
  const undoDelete = () => {
    if (!deleted) return;
    update((d) => {
      const changes = [...d.changes];
      changes.splice(Math.min(deleted.index, changes.length), 0, deleted.change);
      return { ...d, changes };
    });
    setDeleted(null);
  };

  const removed = draft.removedPhotos ?? [];
  const markRemoved = (i: number, on: boolean) => {
    update((d) => {
      const list = (d.removedPhotos ?? []).filter((n) => n !== i);
      return { ...d, removedPhotos: on ? [...list, i].sort((a, b) => a - b) : list };
    });
    ruby.tell(on
      ? `The user marked their photo ${i + 1} as removed: it will not be used. Nothing was deleted.`
      : `The user put their photo ${i + 1} back.`);
  };

  const unsaved = { ok: false as const, error: 'They have marks not added yet. Ask them to add the change or close the tools first.' };
  const marked = (n: number | null) => (n === null ? undefined : annotations.find((a) => a.n === n));
  doAction.current = (action, n) => {
    if (action.startsWith('pick_')) {
      if (!ready) return { ok: false, error: 'The piece is still loading.' };
      setViewOpen(true);
      const picked = action.slice(5) as SurfaceTool;
      if (picked === 'pen' || picked === 'eraser') setMore(true);
      pickTool(picked);
      return { ok: true };
    }
    if (action.startsWith('colour_')) {
      const wanted = MARK_COLOURS.find((c) => c.name.toLowerCase() === action.slice(7));
      if (!wanted) return { ok: false, error: 'That colour is not on the list.' };
      setColour(wanted.value);
      setMore(true);
      return { ok: true };
    }
    switch (action) {
      case 'close_3d_view':
        if (!viewOpen) return { ok: false, error: 'The 3D view is not open.' };
        if (marking && marks.length) return unsaved;
        startMarking(null);
        setSheet(null);
        setViewOpen(false);
        return { ok: true };
      case 'close_picture':
        if (!marking) return { ok: false, error: 'No picture is open for drawing.' };
        if (marks.length) return unsaved;
        startMarking(null);
        return { ok: true };
      case 'close_panel':
        if (sheet) setSheet(null);
        else if (submitAt !== null && !sent) setSubmitAt(null);
        else return { ok: false, error: 'No panel is open.' };
        return { ok: true };
      case 'close_big_picture':
        if (!big) return { ok: false, error: 'No picture is shown big.' };
        setBig(null);
        return { ok: true };
      case 'undo_mark':
        if (history.length < 2) return { ok: false, error: 'There is no mark to undo.' };
        undo();
        return { ok: true };
      case 'clear_marks':
        if (!marks.length) return { ok: false, error: 'There are no marks to clear.' };
        setHistory((h) => [...h, []]);
        return { ok: true };
      case 'enlarge_mark': {
        const item = marked(n);
        if (!item) return { ok: false, error: 'There is no marked picture with that number.' };
        setBig(item.id);
        return { ok: true };
      }
      case 'delete_mark': {
        const item = marked(n);
        if (!item) return { ok: false, error: 'There is no marked picture with that number.' };
        deleteAnnotation(item.id);
        return { ok: true };
      }
      default:
        return { ok: false, error: 'That action is not on the list.' };
    }
  };

  const tools = (
    <MarkTools
      phone={phone}
      enabled={Boolean(marking || still)}
      hint={ready ? 'Stop to draw' : 'Loading'}
      drawing={Boolean(marking)}
      tool={tool}
      onTool={pickTool}
      colour={colour}
      onColour={setColour}
      thick={thick}
      onThick={setThick}
      onUndo={undo}
      canUndo={history.length > 1}
      more={more}
      onMore={setMore}
      onClose={() => {
        if (ruby.active) ruby.closeTools();
        else tell({ type: 'choose', id: 'turn' });
      }}
    />
  );

  // A portal: the screen covers the site header and any page transform.
  return createPortal(
    <div
      data-fix-screen
      onPointerDownCapture={ruby.activity}
      onPointerMoveCapture={marking ? ruby.activity : undefined}
      onKeyDownCapture={ruby.activity}
      className="fixed inset-0 z-[100] flex h-[100dvh] flex-col overflow-hidden overscroll-none bg-background/70 text-foreground backdrop-blur-2xl lg:flex-row lg:items-center lg:justify-center lg:gap-6 lg:p-4">

      {/* The inspect side: the piece first, then their pictures and words. Loads during the opening, unseen. */}
      <section
        aria-label="Your piece"
        aria-hidden={intro || undefined}
        className={intro
          ? 'pointer-events-none invisible absolute inset-0 flex flex-col'
          : `${RUBY_DESK_FRAME} relative flex min-h-0 min-w-0 flex-1 animate-fade-in flex-col overflow-hidden lg:h-[min(900px,94dvh)] lg:max-w-[1100px]`}
      >
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Phone: the tools' own strip above the piece, never over it. Desktop: beside the piece, over it. */}
            {phone && tools}
            <div className="relative min-h-0 flex-1 bg-black">
              {props.glbUrl && <FixStage ref={stage} glbUrl={props.glbUrl} onReady={onReady} onMotion={onMotion} metalLook={metalLook} />}
              {marking && (
                <MarkSurface
                  key={marking.url}
                  url={marking.url}
                  size={marking.size}
                  fit={marking.source === 'view' ? 'cover' : 'contain'}
                  marks={marks}
                  tool={tool}
                  colour={colour}
                  thick={thick}
                  onAdd={addMark}
                  onErase={eraseMark}
                  onSource={(src) => { source.current = src; }}
                />
              )}
              {!phone && tools}
            </div>
          </div>

          {/* Their inputs, grouped: a column beside the piece on a desktop, a strip under it on a phone. */}
          <InputsColumn
            photos={props.inputs.photos}
            status={props.inputs.status}
            pictures={draft.pictures}
            openUrl={marking?.source === 'photo' ? marking.url : null}
            facts={props.facts}
            edits={draft.edits}
            removed={removed}
            onRemove={(i) => markRemoved(i, true)}
            onUndoRemove={(i) => markRemoved(i, false)}
            onOpen={(url) => { if (!(marking && marks.length)) openPicture(url); }}
            onAddFiles={(files) => void addFiles(files)}
            onSave={saveEdit}
            onPreviewMetal={setPickedMetal}
          />
        </div>

      {sheet === 'request' && (
        <RequestSheet
          facts={props.facts}
          edits={draft.edits}
          inputs={props.inputs}
          pictures={draft.pictures}
          touch={touch}
          onAddFiles={(files) => void addFiles(files)}
          onNote={(id, note) => update((d) => ({ ...d, pictures: d.pictures.map((p) => (p.id === id ? { ...p, note } : p)) }))}
          onRemove={(id) => update((d) => ({ ...d, pictures: d.pictures.filter((p) => p.id !== id) }))}
          onMark={(url) => {
            openPicture(url);
            close();
          }}
          onSpecSheet={props.onSpecSheet}
          onClose={close}
        />
      )}
      {sheet === 'changes' && (
        <ChangesSheet
          changes={draft.changes}
          status={status}
          onSend={ruby.active ? undefined : () => {
            trackFixCadSendClicked({ changes: count, pictures: draft.pictures.length });
            close();
            openSubmit();
          }}
          onRemove={(id) => {
            update((d) => removeChange(d, id));
            if (count === 1) close();
          }}
          onClose={close}
        />
      )}
      </section>

      <FixChat
        intro={intro}
        onBack={exit}
        label={ruby.subtitle ?? (props.voice ? 'Ruby · AI' : TYPED_ONLY)}
        messages={chat}
        tail={sent ? null : ruby.active ? ruby.tail : props.voice && (callStatus === 'idle' || callStatus === 'connecting') ? null : guideLine(guide, props.jewelryType, count)}
        notice={(ruby.active ? ruby.warning : ruby.waiting ?? notice) ?? (status && SAVE_PROBLEM.test(status) ? status : null)}
        call={props.voice && ruby.call}
        onEnd={endCall}
        captions={{ on: captionsOn, toggle: () => setCaptionsOn((on) => !on) }}
        language={props.voice ? { languages, value: language, onChange: pickLanguage } : undefined}
        onOpenView={offerView ? () => {
          setViewOpen(true);
          ruby.tell('The user tapped Yes, open 3D. The 3D view is open now.');
        } : undefined}
        annotations={annotations}
        onComment={comment}
        onCommentDone={commentDone}
        onDelete={deleteAnnotation}
        deleted={deleted && { n: deleted.n }}
        onUndoDelete={undoDelete}
        big={big}
        onBig={setBig}
        card={submitAt === null ? null : { at: submitAt, node: <SubmitCard submit={submit} price={cost} onNotNow={notNow} /> }}
        onChoose={(id) => (ruby.active ? ruby.choose(id) : tell({ type: 'choose', id }))}
        onType={(text) => {
          const went = ruby.say(text);
          if (went === 'scripted') toGuide(text);
          else if (went === 'lost') setNotice('That did not reach Ruby. Try again.');
        }}
      />
      {ending && <EndSubmitPopup submit={submit} price={cost} onNoThanks={answered} onDone={answered} />}
    </div>,
    document.body,
  );
}
