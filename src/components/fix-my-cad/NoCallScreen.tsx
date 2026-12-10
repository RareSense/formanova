/**
 * Revise My CAD with No call (owner 2026-12-10): like commenting on a PDF. No Ruby,
 * no chat, no AI. The piece fills the screen with the drawing tools on top. A tap
 * (Point, the default) or a circle / arrow opens a small note box right there; the
 * mark and its note are one change. "Anything else?" under the piece takes general
 * notes. Their notes are listed beside the piece (a strip under it on a phone), each
 * can be edited or deleted, and Submit uses the same submit step as the call.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCadBreakpoint } from '@/hooks/use-cad-breakpoint';
import { newId } from '@/lib/fix-my-cad/id';
import { coverRect, MARK_COLOURS, type Mark, type Size } from '@/lib/fix-my-cad/marks';
import { composePicture } from '@/lib/fix-my-cad/pictures';
import { TO_SINGULAR } from '@/lib/jewelry-utils';
import {
  trackFixCadChangeAdded, trackFixCadClosed, trackFixCadOpened, trackFixCadSendClicked,
} from '@/lib/posthog-events';
import { SendSheet } from './ChangeSheets';
import { FixStage, type FixStageHandle, type Still } from './FixStage';
import { MarkSurface, type SurfaceTool } from './MarkSurface';
import { MarkTools } from './MarkTools';
import { SendConfirm, type FixSend } from './SendConfirm';
import { clearedDraft } from '@/lib/fix-my-cad/storage';
import { useFixDraft } from './useFixDraft';

export interface NoCallScreenProps {
  userId: string;
  assetId: string;
  glbUrl: string | null;
  jewelryType: string | null | undefined;
  originalWords: string;
  onClose: () => void;
  send?: FixSend;
}

const NOTE_W = 256;

export function NoCallScreen(props: NoCallScreenProps) {
  const phone = useCadBreakpoint() === 'phone';
  const { draft, update } = useFixDraft(props.userId, props.assetId);
  const stage = useRef<FixStageHandle>(null);
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const onReady = useRef(() => setReady(true)).current;
  const [still, setStill] = useState<Still | null>(null);
  const [view, setView] = useState<{ url: string; size: Size } | null>(null);
  const [history, setHistory] = useState<Mark[][]>([[]]);
  const marks = history[history.length - 1];
  const [tool, setTool] = useState<SurfaceTool>('point');
  const [colour, setColour] = useState<string>(MARK_COLOURS[0].value);
  const [thick, setThick] = useState(false);
  const [more, setMore] = useState(false);
  /** The mark waiting for its note, and the note being written. */
  const [pending, setPending] = useState<Mark | null>(null);
  const [note, setNote] = useState('');
  const [general, setGeneral] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const openedAt = useRef(Date.now());
  const changes = draft.changes;

  useEffect(() => {
    trackFixCadOpened({ category: TO_SINGULAR[props.jewelryType ?? ''] ?? props.jewelryType ?? 'unknown' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per opening: jewelryType is fixed for this screen. Watch: a second opened event if this is ever keyed differently.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, []);

  const hold = (next: { url: string; size: Size } | null) => {
    setView(next);
    setHistory([[]]);
    setPending(null);
    if (!next) setMore(false);
  };
  const pickTool = (next: SurfaceTool) => {
    setTool(next);
    if (view) return;
    const shot = ready ? still ?? stage.current?.snapshot() : null;
    if (shot) hold({ url: shot.src, size: shot.size });
  };
  const addMark = (mark: Mark) => {
    if (pending) return;
    setHistory((h) => [...h, [...h[h.length - 1], mark]]);
    // Text written on the picture is its own note already.
    if (mark.tool === 'text') { void addChange(mark.text ?? '', mark); return; }
    setPending(mark);
    setNote('');
  };
  const dropPending = () => {
    if (pending) setHistory((h) => [...h, h[h.length - 1].filter((m) => m.id !== pending.id)]);
    setPending(null);
  };
  const addChange = async (text: string, mark: Mark | null) => {
    const picture = mark && view ? await composePicture(view.url, [mark]) : null;
    trackFixCadChangeAdded({ source: mark ? 'view' : 'words', marks: mark ? 1 : 0 });
    update((d) => ({
      ...d,
      changes: [...d.changes, { id: newId(), text, picture, marks: mark ? [mark] : [], source: mark ? 'view' : 'words', at: Date.now() }],
    }));
  };
  const savePin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending || !note.trim()) return;
    void addChange(note.trim(), pending);
    setPending(null);
  };
  const saveGeneral = (e: React.FormEvent) => {
    e.preventDefault();
    if (!general.trim()) return;
    void addChange(general.trim(), null);
    setGeneral('');
  };
  const remove = (id: string) => update((d) => ({ ...d, changes: d.changes.filter((c) => c.id !== id) }));
  const saveEdit = () => {
    if (editing?.text.trim()) {
      const text = editing.text.trim();
      update((d) => ({ ...d, changes: d.changes.map((c) => (c.id === editing.id ? { ...c, text } : c)) }));
    }
    setEditing(null);
  };
  const left = useRef(false);
  const leave = () => {
    if (left.current) return;
    left.current = true;
    trackFixCadClosed({ changes: changes.length, seconds: Math.round((Date.now() - openedAt.current) / 1000) });
    props.onClose();
  };

  // Where the note box sits: beside the mark's end, kept on screen.
  const pinAt = (() => {
    const rect = box.current?.getBoundingClientRect();
    if (!pending || !view || !rect) return null;
    const r = coverRect({ w: rect.width, h: rect.height }, view.size);
    const p = pending.points[pending.points.length - 1];
    const x = r.x + p.x * r.w;
    const y = r.y + p.y * r.h;
    const width = Math.min(NOTE_W, rect.width - 16);
    return {
      left: Math.min(Math.max(8, x - width / 2), rect.width - width - 8),
      top: y + 140 > rect.height ? Math.max(8, y - 128) : y + 20,
      width,
    };
  })();

  const tools = (
    <MarkTools
      phone={phone}
      enabled={Boolean(view || still)}
      hint={ready ? 'Stop to draw' : 'Loading'}
      drawing={Boolean(view)}
      tool={tool}
      onTool={pickTool}
      colour={colour}
      onColour={setColour}
      thick={thick}
      onThick={setThick}
      onUndo={() => { if (history.length > 1) { setHistory(history.slice(0, -1)); setPending(null); } }}
      canUndo={history.length > 1}
      more={more}
      onMore={setMore}
      onClose={() => hold(null)}
    />
  );

  const list = (
    <ol aria-label="My notes" className="flex flex-col gap-2">
      {changes.map((c, i) => (
        <li key={c.id} className="flex items-start gap-2 border border-border bg-background p-2">
          <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center bg-foreground text-xs font-bold text-background">{i + 1}</span>
          {editing?.id === c.id ? (
            <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
              <input
                autoFocus
                aria-label={`Edit note ${i + 1}`}
                value={editing.text}
                onChange={(e) => setEditing({ id: c.id, text: e.target.value })}
                maxLength={500}
                className="h-11 min-w-0 flex-1 border border-input bg-background px-2 text-base"
              />
              <Button type="submit" className="h-11 rounded-none px-4">Save</Button>
            </form>
          ) : (
            <>
              <p className="min-w-0 flex-1 break-words pt-1 text-sm">{c.text}</p>
              <Button type="button" variant="ghost" aria-label={`Edit note ${i + 1}`} className="h-11 w-11 shrink-0 rounded-none p-0" onClick={() => setEditing({ id: c.id, text: c.text })}>
                <Pencil className="h-4 w-4" />
              </Button>
              <Button type="button" variant="ghost" aria-label={`Delete note ${i + 1}`} className="h-11 w-11 shrink-0 rounded-none p-0" onClick={() => remove(c.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </>
          )}
        </li>
      ))}
    </ol>
  );

  const submit = (
    <Button
      type="button"
      className="h-12 w-full rounded-none px-6"
      disabled={!changes.length}
      onClick={() => {
        trackFixCadSendClicked({ changes: changes.length, pictures: draft.pictures.length });
        setSending(true);
      }}
    >
      Submit{changes.length ? ` (${changes.length})` : ''}
    </Button>
  );

  return createPortal(
    <div data-fix-screen className="fixed inset-0 z-[100] flex h-[100dvh] flex-col overflow-hidden overscroll-none bg-background text-foreground lg:flex-row">
      <section aria-label="Your piece" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1">
          <Button type="button" variant="ghost" aria-label="Close Revise My CAD" className="h-11 rounded-none px-3" onClick={leave}>
            <ArrowLeft className="h-5 w-5 sm:mr-1.5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Back</span>
          </Button>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">No call</p>
        </div>
        {phone && tools}
        <div ref={box} className="relative min-h-0 flex-1 bg-black">
          {props.glbUrl && <FixStage ref={stage} glbUrl={props.glbUrl} onReady={onReady} onMotion={setStill} />}
          {view && (
            <MarkSurface
              key={view.url}
              url={view.url}
              size={view.size}
              fit="cover"
              marks={marks}
              tool={tool}
              colour={colour}
              thick={thick}
              onAdd={addMark}
              onErase={(id) => setHistory((h) => [...h, h[h.length - 1].filter((m) => m.id !== id)])}
              onSource={() => {}}
            />
          )}
          {!phone && tools}
          {pending && pinAt && (
            <form
              onSubmit={savePin}
              aria-label="Note for this spot"
              className="absolute z-30 flex flex-col gap-2 border-2 border-foreground bg-background p-2 shadow-lg"
              style={{ left: pinAt.left, top: pinAt.top, width: pinAt.width }}
            >
              <textarea
                autoFocus
                aria-label="Note for this spot"
                placeholder="What should change here?"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={2}
                className="min-h-11 w-full resize-none border border-input bg-background px-2 py-1 text-base"
              />
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-11 rounded-none px-4" onClick={dropPending}>Cancel</Button>
                <Button type="submit" className="h-11 rounded-none px-4" disabled={!note.trim()}>Add</Button>
              </div>
            </form>
          )}
        </div>
        <form onSubmit={saveGeneral} className="flex shrink-0 gap-2 border-t border-border p-2">
          <input
            aria-label="Anything else?"
            placeholder="Anything else?"
            value={general}
            onChange={(e) => setGeneral(e.target.value)}
            maxLength={500}
            className="h-11 min-w-0 flex-1 border border-input bg-background px-3 text-base"
          />
          <Button type="submit" aria-label="Add to my notes" className="h-11 rounded-none px-4" disabled={!general.trim()}>Add</Button>
        </form>
      </section>

      {phone ? (
        <div className="shrink-0 border-t-2 border-foreground p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
          {changes.length > 0 && (
            <Button type="button" variant="ghost" className="mb-2 h-11 w-full justify-between rounded-none px-3" aria-expanded={listOpen} onClick={() => setListOpen((o) => !o)}>
              My notes ({changes.length})
              {listOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </Button>
          )}
          {listOpen && <div className="mb-2 max-h-[35dvh] overflow-y-auto">{list}</div>}
          {submit}
        </div>
      ) : (
        <aside aria-label="My notes" className="flex w-80 shrink-0 flex-col gap-3 border-l-2 border-foreground p-3">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">My notes</h2>
          <div className="min-h-0 flex-1 overflow-y-auto">{list}</div>
          {submit}
        </aside>
      )}

      {sending && (
        <div className="fixed inset-0 z-[110] flex">
          {props.send ? (
            <SendConfirm
              assetId={props.assetId}
              draft={draft}
              originalWords={props.originalWords}
              send={props.send}
              sent={sent}
              sessionId={() => undefined}
              onSent={() => {
                setSent(true);
                update(clearedDraft);
              }}
              onClose={() => setSending(false)}
              onFinish={() => { setSending(false); leave(); }}
            />
          ) : <SendSheet count={changes.length} onClose={() => setSending(false)} />}
        </div>
      )}
    </div>,
    document.body,
  );
}
