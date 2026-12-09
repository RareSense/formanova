/**
 * Improve My CAD, as a call with Ruby: the piece, the drawing tools and the call
 * bar. The tools are greyed while the piece turns; when it stops the screen holds
 * that view by itself and the user just draws on it (no button for that). While
 * there are unsaved marks the piece does not turn. "My request", pictures,
 * "My changes" and the send step open only when Ruby opens them (or the typed
 * guide, when Ruby cannot answer), and the user can close each one.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCadBreakpoint, useCadCanHover } from '@/hooks/use-cad-breakpoint';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { newId } from '@/lib/fix-my-cad/id';
import { guideLine, guideReduce, initialGuide, type GuideEvent } from '@/lib/fix-my-cad/guide';
import { MARK_COLOURS, type Mark, type Size } from '@/lib/fix-my-cad/marks';
import { composePicture, fileToPicture } from '@/lib/fix-my-cad/pictures';
import { TO_SINGULAR } from '@/lib/jewelry-utils';
import {
  trackFixCadChangeAdded, trackFixCadChangeDeclined, trackFixCadClosed,
  trackFixCadOpened, trackFixCadPictureAdded, trackFixCadSendClicked,
} from '@/lib/posthog-events';
import { ChangesSheet, SendSheet } from './ChangeSheets';
import { SendConfirm, type FixSend } from './SendConfirm';
import { FixStage, type FixStageHandle, type Still } from './FixStage';
import { FixCallBar } from './FixCallBar';
import { MarkSurface, type SurfaceTool } from './MarkSurface';
import { MarkTools } from './MarkTools';
import { RequestSheet, type FixInputs } from './RequestSheet';
import { useFixDraft } from './useFixDraft';
import { useFixVoice, type FixVoice } from './useFixVoice';

export interface FixScreenProps {
  userId: string;
  assetId: string;
  glbUrl: string;
  /** e.g. "V2" */
  versionName: string;
  jewelryType: string | null | undefined;
  facts: RequestFacts;
  inputs: FixInputs;
  onSpecSheet?: () => void;
  onClose: () => void;
  /** The live Ruby call; without it the screen is the typed guide only. */
  voice?: FixVoice;
  /** Sending, when its build flag is on. Without it "Send my changes" says it is not available. */
  send?: FixSend;
}

export type { FixSend };

/** What the typed guide says once the improve has started; the scripted lines never mention the queue before. */
const SENT_LINE = { say: 'Your improvement request was sent to the team.', choices: [] as { id: never; label: string }[] };
const TYPED_ONLY = 'Typed guide. Voice calls are not available yet.';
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
        id: newId(), text, picture, marks: drawn?.marks ?? [], source: drawn?.kind ?? 'words',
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
    sheet,
    sendAvailable: Boolean(props.send?.improvable),
    sent,
    setSheet,
    setMore,
    setTool,
    setThick,
    pieceReady: ready,
    still: Boolean(still),
    holdView,
    showLive: () => { startMarking(null); setGuide(initialGuide); },
    openPicture,
    turnView: (view) => stage.current?.showView(view) ?? false,
    add: (text) => { void addChange(text); },
  });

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
  const close = () => setSheet(null);
  const leave = () => {
    trackFixCadClosed({ changes: count, seconds: Math.round((Date.now() - openedAt.current) / 1000) });
    props.onClose();
  };

  // A portal: the screen covers the site header and any page transform.
  return createPortal(
    <div
      data-fix-screen
      onPointerDownCapture={ruby.activity}
      onPointerMoveCapture={marking ? ruby.activity : undefined}
      onKeyDownCapture={ruby.activity}
      className="fixed inset-0 z-[100] flex h-[100dvh] flex-col overflow-hidden overscroll-none bg-background text-foreground">

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1 bg-black">
          <FixStage ref={stage} glbUrl={props.glbUrl} onReady={onReady} onMotion={onMotion} />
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
          {/* Like the sales call: no title bar, only a way back. */}
          <Button
            type="button"
            variant="ghost"
            aria-label="Close Improve My CAD"
            title="Close"
            onClick={leave}
            className="absolute left-2 top-2 z-20 h-11 rounded-none bg-background/80 px-4 font-mono text-[10px] uppercase tracking-[0.2em]"
          >
            <ArrowLeft className="h-4 w-4 sm:mr-1.5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Back</span>
          </Button>
        </div>

        <MarkTools
          phone={phone}
          enabled={Boolean(marking || still)}
          hint={ready ? 'Stop turning to draw' : 'Loading your piece'}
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

      {sheet === 'request' && (
        <RequestSheet
          facts={props.facts}
          edits={draft.edits}
          inputs={props.inputs}
          pictures={draft.pictures}
          touch={touch}
          onEdit={(field, value) => update((d) => ({ ...d, edits: { ...d.edits, [field]: value } }))}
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
            setSheet('send');
          }}
          onRemove={(id) => {
            update((d) => ({ ...d, changes: d.changes.filter((c) => c.id !== id) }));
            if (count === 1) close();
          }}
          onClose={close}
        />
      )}
      {sheet === 'send' && (props.send ? (
        <SendConfirm
          assetId={props.assetId}
          draft={draft}
          send={props.send}
          sent={sent}
          sessionId={ruby.sessionId}
          onSent={() => {
            setSent(true);
            // The request is with the team now: the saved draft is not a second, unsent copy.
            update((d) => ({ ...d, changes: [], pictures: [], edits: {} }));
          }}
          onClose={close}
          onFinish={() => { close(); props.onClose(); }}
        />
      ) : <SendSheet count={count} onClose={close} />)}
      </div>

      <FixCallBar
        label={ruby.subtitle ?? (props.voice ? 'Ruby · AI' : TYPED_ONLY)}
        line={sent ? SENT_LINE : ruby.active ? ruby.line : guideLine(guide, props.jewelryType, count)}
        notice={(ruby.active ? ruby.warning : ruby.waiting ?? notice) ?? (status && SAVE_PROBLEM.test(status) ? status : null)}
        call={props.voice && ruby.call}
        onChoose={(id) => (ruby.active ? ruby.choose(id) : tell({ type: 'choose', id }))}
        onType={(text) => {
          const went = ruby.say(text);
          if (went === 'scripted') tell({ type: 'typed', text });
          else if (went === 'lost') setNotice('That did not reach Ruby. Try again.');
        }}
      />
    </div>,
    document.body,
  );
}
