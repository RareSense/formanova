/**
 * Puts Ruby on the Improve My CAD screen, on a call or typed: what her tools may
 * show, the Yes / No card, what the panel says, and saving the conversation.
 * Only a tap here adds a change. The scripted guide is the last fallback.
 */
import { useEffect, useRef, useState } from 'react';

import type { CadRingVersion } from '@/lib/cad-versions-api';
import { addedLabel, buildCallContext, photoLabel } from '@/lib/fix-my-cad/call-context';
import {
  buildFixCallRecord, retryFixCalls, saveFixCall, saveFixCallOnPageHide, type FixSession,
} from '@/lib/fix-my-cad/call-record';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { EXTRA_TOOLS, type ActionResult, type FixScreenControls, type FixView, type ScreenAction } from '@/lib/fix-my-cad/fix-tools';
import type { GuideChoiceId, GuideLine } from '@/lib/fix-my-cad/guide';
import { mergeThreads } from '@/lib/fix-my-cad/chat';
import { editLine, metalShown, readEdit, type EditField } from '@/lib/fix-my-cad/request-edit';
import type { FixDraft } from '@/lib/fix-my-cad/storage';
import { knownReference, warmReferences } from '@/lib/fix-my-cad/draft-api';
import { useFixCall, type FixCallOptions } from '@/lib/fix-my-cad/useFixCall';
import { useFixText, type FixTextOptions } from '@/lib/fix-my-cad/useFixText';
import { trackFixCadChangeDeclined } from '@/lib/posthog-events';
import type { SurfaceTool } from './MarkSurface';

export interface FixVoice {
  /** False while the price is still loading: the call waits for its facts. */
  ready: boolean;
  version: Partial<CadRingVersion>;
  priceCredits: number | null;
  creditsAvailable: number | null;
  createCall?: FixCallOptions['createCall'];
  createSession?: FixCallOptions['createSession'];
  sendText?: FixTextOptions['send'];
}

/** What the screen lends to the call. Showing only, plus the tap handler `add`. */
export interface VoiceScreen {
  voice?: FixVoice;
  userId: string;
  assetId: string;
  /** Hands words to the scripted guide when Ruby cannot answer. */
  scripted: (text: string) => void;
  facts: RequestFacts;
  versionName: string;
  photos: string[];
  /** The draft and the original request are in. */
  loaded: boolean;
  draft: FixDraft;
  marking: boolean;
  markCount: number;
  /** Pen, Eraser, Thick and the colours are shown (under More). */
  more: boolean;
  sheet: 'request' | 'changes' | 'send' | null;
  /** This screen can really send (build flag on and the version can be improved). */
  sendAvailable: boolean;
  /** The changes were really sent: a started improve, not a tap on a button. */
  sent: boolean;
  /** What Submit sent in this call: the improve run and the draft as it was (the draft itself is cleared). */
  submitted?: { workflowId: string | null; draft: FixDraft } | null;
  setSheet: (sheet: 'request' | 'changes' | 'send' | null) => void;
  setMore: (more: boolean) => void;
  setTool: (tool: SurfaceTool) => void;
  setThick: (thick: boolean) => void;
  /** The call's language, as picked (sales picker). */
  language: string;
  /** The 3D view is open; openView opens it (only after they said yes). */
  viewOpen: boolean;
  openView: () => void;
  captionsOn: boolean;
  setCaptions: (on: boolean) => void;
  /** Their changes are saved as a draft. */
  draftSaved: boolean;
  /** A simple action they asked Ruby for (close, pick a tool, undo, enlarge or delete a mark...). */
  screenAction: (action: ScreenAction, number: number | null) => ActionResult;
  setLanguage: (code: string) => ActionResult;
  /** The piece is loaded. */
  pieceReady: boolean;
  /** The piece has stopped turning and the screen holds the view: the tools are usable. */
  still: boolean;
  /** Draws on the view as it is now; false while loading or with unsaved marks. */
  holdView: () => boolean;
  showLive: () => void;
  openPicture: (url: string) => void;
  turnView: (view: FixView) => boolean;
  add: (text: string) => void;
  /** The tap handler for an accepted request edit: stores it and its one change. */
  applyEdit: (field: EditField, value: string) => void;
}

/** What Ruby's Yes / No card holds: a change in words, or one request line with its checked value. */
interface Proposal {
  text: string;
  edit?: { field: EditField; value: string };
}

const RENDER_WAIT_MS = 60;
/** On the main row (owner 2026-12-10: Text moved out of More); the rest open under More. */
const BASIC_TOOLS = ['circle', 'arrow', 'point', 'text', 'undo'];
const MORE_TOOLS = EXTRA_TOOLS.filter((t) => t !== 'text');

const NO_CALL: Record<string, string> = {
  mic_denied: 'Microphone not allowed. Type to Ruby.',
  mic_missing: 'No microphone found. Type to Ruby.',
};
const SCRIPTED = 'Scripted guide, not Ruby.';

export function useFixVoice(screen: VoiceScreen) {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const now = useRef(screen);
  now.current = screen;
  const pending = useRef(proposal);
  pending.current = proposal;

  const context = () => {
    const s = now.current;
    return buildCallContext({
      facts: s.facts, edits: s.draft.edits, version: s.voice?.version ?? {}, versionName: s.versionName,
      photos: s.photos, pictures: s.draft.pictures, changes: s.draft.changes,
      priceCredits: s.voice?.priceCredits ?? null, creditsAvailable: s.voice?.creditsAvailable ?? null,
      send: { available: s.sendAvailable, sent: s.sent },
    });
  };

  /** A new picture would throw away marks the user has not turned into a change yet. */
  const free = () => !now.current.markCount;

  const controls: FixScreenControls = {
    read: () => {
      const s = now.current;
      return {
        view_open: s.viewOpen,
        captions_on: s.captionsOn,
        draft_saved: s.draftSaved,
        // Always on screen; greyed while the piece turns.
        tools_visible: [...BASIC_TOOLS, ...(s.more ? MORE_TOOLS : [])],
        tools_enabled: s.marking || s.still,
        view_held: s.marking,
        changes_count: s.draft.changes.length,
        open_sheet: s.sheet,
        awaiting_tap: pending.current !== null,
        sent: s.sent,
      };
    },
    openView: () => now.current.openView(),
    setCaptions: (on) => now.current.setCaptions(on),
    endCall: () => hangUp.current(),
    screenAction: (action, number) => now.current.screenAction(action, number),
    setLanguage: (code) => now.current.setLanguage(code),
    showView: (view) => {
      if (!free()) return false;
      now.current.setSheet(null);
      now.current.showLive();
      return now.current.turnView(view);
    },
    showDrawingTools: () => {
      now.current.setSheet(null);
      return now.current.pieceReady;
    },
    holdView: () => {
      const s = now.current;
      if (!s.pieceReady) return 'loading';
      if (s.markCount) return 'unsaved_marks';
      s.setSheet(null);
      return s.holdView() ? 'held' : 'loading';
    },
    showExtraTool: (tool) => {
      if (!controls.showDrawingTools()) return false;
      if (tool !== 'text') now.current.setMore(true);
      if (tool === 'thick') now.current.setThick(true);
      else if (tool !== 'colour') now.current.setTool(tool);
      return true;
    },
    showReference: (label) => {
      const s = now.current;
      const wanted = label.trim().toLowerCase();
      const url = s.photos.find((_, i) => photoLabel(i) === wanted)
        ?? s.draft.pictures.find((_, i) => addedLabel(i) === wanted)?.src;
      if (!url || !free()) return false;
      s.setSheet(null);
      s.openPicture(url);
      return true;
    },
    showImageUpload: () => now.current.setSheet('request'),
    proposeChange: (text) => {
      now.current.setSheet(null);
      pending.current = { text };
      setProposal({ text });
    },
    proposeEdit: (field, value) => {
      const s = now.current;
      const read = readEdit(field, value, s.facts);
      if (read.ok === false) return read;
      const shown = s.draft.edits[field] ?? s.facts[field];
      if (read.value === shown) return { ok: false, error: `It already says ${shown}.` };
      const line = editLine(field, s.facts[field], read.value);
      const next = { text: line, edit: { field, value: read.value } };
      s.setSheet(null);
      pending.current = next;
      setProposal(next);
      return { ...read, line };
    },
    openRequest: () => {
      const s = now.current;
      s.setSheet('request');
      const value = (key: keyof RequestFacts) => s.draft.edits[key] || s.facts[key] || 'UNKNOWN';
      return {
        your_words: value('words'), piece: value('pieceType'), dimensions: value('dimensions'), metal_asked: value('metal'),
        weight_asked: value('weightAsked'), estimated_weight: s.facts.weightMade || 'UNKNOWN',
      };
    },
    openSend: () => now.current.setSheet('send'),
    openChanges: () => now.current.setSheet('changes'),
    sendingAvailable: () => now.current.sendAvailable && !now.current.sent,
    rendered: () => new Promise((resolve) => setTimeout(resolve, RENDER_WAIT_MS)),
  };

  /** The draft the call is about: the submitted one when Submit cleared it, else the current one. */
  const callDraft = () => now.current.submitted?.draft ?? now.current.draft;
  const recordOf = (session: FixSession) => {
    const d = callDraft();
    return buildFixCallRecord({
      ...session, assetId: now.current.assetId, changes: d.changes, endedAt: Date.now(),
      improveWorkflowId: now.current.submitted?.workflowId ?? null,
      edits: d.edits, pictures: d.pictures, removedPhotos: d.removedPhotos,
    });
  };
  /** The newest recordOf, for the page-hide listener (it reads only refs, so it never goes stale). */
  const latestRecordOf = useRef(recordOf);
  latestRecordOf.current = recordOf;
  // Pictures are linked by reference: let any not yet uploaded finish (3 s at most), then save.
  const save = (session: FixSession) => {
    const d = callDraft();
    const missing = [...d.changes.map((c) => c.picture), ...d.pictures.map((p) => p.src)]
      .filter((src): src is string => Boolean(src) && !knownReference(src));
    // Nothing to upload (the usual case: the draft already saved them): save at once, as before.
    if (!missing.length) { void saveFixCall(now.current.userId, recordOf(session)); return; }
    void warmReferences(missing).then(() => saveFixCall(now.current.userId, recordOf(session)));
  };
  const changeIds = () => now.current.draft.changes.map((c) => c.id);

  const call = useFixCall({
    language: screen.language,
    controls,
    getContext: context,
    changeIds,
    onRecord: save,
    createCall: screen.voice?.createCall,
    createSession: screen.voice?.createSession,
  });
  const text = useFixText({
    language: screen.language,
    controls,
    getContext: context,
    changeIds,
    send: screen.voice?.sendText,
    onRecord: save,
    onUnavailable: (words) => now.current.scripted(words),
  });

  const live = call.status === 'live';
  /** Ruby's end_call: only a live call can be hung up (the typed chat has nothing to end). */
  const hangUp = useRef<() => boolean>(() => false);
  hangUp.current = () => (call.status === 'live' ? call.endAfterGoodbye() : false);
  const noCall = Boolean(screen.voice) && (call.status === 'failed' || call.status === 'ended');
  const typing = noCall && text.status !== 'failed';
  /** Ruby is answering, on the call or typed; otherwise it is the scripted guide. */
  const active = live || typing;

  // A tab closed mid-conversation still saves it; a failed save is sent again on the next visit.
  const { snapshot: callSoFar } = call;
  const { snapshot: chatSoFar } = text;
  useEffect(() => { void retryFixCalls(now.current.userId); }, []);
  useEffect(() => {
    const onHide = () => {
      for (const session of [callSoFar('page_closed'), chatSoFar('page_closed')]) {
        if (session) saveFixCallOnPageHide(now.current.userId, latestRecordOf.current(session));
      }
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [callSoFar, chatSoFar]);

  // Typed while the call was still ringing: it waits for whoever answers.
  const waiting = useRef<string[]>([]);
  const [queued, setQueued] = useState(false);
  const { say: sayOnCall, status: callStatus } = call;
  const { say: sayTyped, finish: finishChat } = text;
  useEffect(() => {
    if (callStatus === 'idle' || callStatus === 'connecting' || !waiting.current.length) return;
    const words = waiting.current.splice(0);
    setQueued(false);
    for (const line of words) {
      if (callStatus === 'live') sayOnCall(line);
      else sayTyped(line);
    }
  }, [callStatus, sayOnCall, sayTyped]);

  /** A typed message. 'scripted' when no Ruby is there to take it. */
  const say = (words: string): 'sent' | 'lost' | 'scripted' => {
    if (live) return sayOnCall(words) ? 'sent' : 'lost';
    if (!screen.voice || text.status === 'failed') return 'scripted';
    if (noCall) sayTyped(words);
    else {
      waiting.current.push(words);
      setQueued(true);
    }
    return 'sent';
  };

  const startCall = () => {
    finishChat();
    return call.start();
  };

  // One way in (owner): the screen opens on the call, once its facts are there.
  const started = useRef(false);
  const ready = Boolean(screen.voice?.ready && screen.loaded);
  const { start } = call;
  useEffect(() => {
    if (!ready || started.current) return;
    const timer = setTimeout(() => { started.current = true; void start(); }, 0);
    return () => clearTimeout(timer);
  }, [ready, start]);

  // A card nobody tapped does not outlive its call.
  const ended = call.status === 'ended' || call.status === 'failed';
  useEffect(() => { if (ended) setProposal(null); }, [ended]);

  // What the user did, told to Ruby. She cannot see any of it.
  const counts = { changes: screen.draft.changes.length, pictures: screen.draft.pictures.length, marks: screen.markCount };
  const before = useRef(counts);
  const { note: noteOnCall } = call;
  const { note: noteTyped } = text;
  const note = live ? noteOnCall : noteTyped;
  useEffect(() => {
    const was = before.current;
    before.current = { changes: counts.changes, pictures: counts.pictures, marks: counts.marks };
    // After a send the draft is cleared on purpose: that is not the user removing changes.
    if (!active || now.current.sent) return;
    // A request edit tells Ruby itself (noteEdit), with what changed.
    const newest = now.current.draft.changes[counts.changes - 1];
    if (counts.changes > was.changes && !newest?.field) note(`The user tapped Yes. Change ${counts.changes} was added.`);
    if (counts.changes < was.changes) note(`The user removed a change. ${counts.changes} remain.`);
    if (counts.pictures > was.pictures) note(`The user added photo ${counts.pictures}. You cannot see it.`);
    if (counts.marks && !was.marks) note('The user drew a mark. You cannot see it; ask what is wrong there.');
  }, [counts.changes, counts.pictures, counts.marks, active, note]);

  // The one thing Ruby may say about the queue is told to her only after a real send.
  const wasSent = useRef(screen.sent);
  useEffect(() => {
    if (screen.sent && !wasSent.current && active) note('The user tapped Yes, submit. The changes were submitted and the price was charged. Say only: "Submitted. Your CAD is in the queue."');
    wasSent.current = screen.sent;
  }, [screen.sent, active, note]);

  // Like the sales call: only her words on screen. The one card is her Yes / No.
  const line: GuideLine = proposal
    ? {
      say: proposal.edit ? `${metalShown(proposal.text).replace(' -> ', ' → ')}?` : `Add this change: "${proposal.text}"?`,
      choices: [{ id: 'yes', label: 'Yes, add it' }, { id: 'no', label: 'No' }],
    }
    : {
      say: live
        ? call.caption || 'Ruby is on the line.'
        : text.status === 'thinking' ? 'Ruby is typing...' : text.caption || 'What should change?',
      choices: [],
    };

  // The chat (owner 2026-12-10, like WhatsApp): every word of the call and the typed chats, in order.
  const messages = mergeThreads(call.messages, text.messages);
  /**
   * What the chat shows after the thread: her Yes / No card, "typing", or the typed chat's first line.
   * On the call nothing is put in her mouth: before she speaks the chat stays empty.
   */
  const onCall = live || call.status === 'connecting';
  const tail: GuideLine | null = proposal || (!live && text.status === 'thinking') || (!messages.length && !onCall) ? line : null;

  /** The panel's buttons during a call. These taps are the only thing that adds. */
  const choose = (id: GuideChoiceId) => {
    call.clearWarning();
    text.clearWarning();
    if (id === 'yes' && proposal?.edit) {
      now.current.applyEdit(proposal.edit.field, proposal.edit.value);
      setProposal(null);
    } else if (id === 'yes' && proposal) {
      now.current.add(proposal.text);
      setProposal(null);
      now.current.showLive();
    } else if (id === 'no') {
      trackFixCadChangeDeclined();
      setProposal(null);
      note('The user tapped No. Nothing was added.');
    }
  };

  /** The user closed the picture they were drawing on (unsaved marks go) to turn the piece again. */
  const closeTools = () => {
    now.current.showLive();
    if (active) note('The user closed the drawing tools.');
  };

  const subtitle = live
    ? 'Ruby · AI'
    : call.status === 'connecting'
      ? 'Calling Ruby'
      : typing
        ? NO_CALL[call.error ?? ''] ?? (call.status === 'ended' ? 'Call ended. Type to Ruby.' : 'No call. Type to Ruby.')
        : noCall ? SCRIPTED : undefined;

  /** The id of the conversation so far (call or typed), for the team's request. */
  const sessionId = () => callSoFar('page_closed')?.sessionId || chatSoFar('page_closed')?.sessionId || undefined;

  /** A request line the user changed (their Save or their Yes), told to Ruby as it now stands. */
  const noteEdit = (text: string) => { if (active) note(`The user changed their request. ${text}. Nothing was sent.`); };

  /** Something the user did on screen, told to Ruby as it happened ("[Screen] ..."). */
  const tell = (text: string) => { if (active) note(text); };

  return {
    active, line, messages, tail, choose, closeTools, say, subtitle, sessionId, noteEdit, tell,
    /** The request edit on Ruby's card, waiting for a tap (the piece previews a metal one). */
    proposedEdit: proposal?.edit ?? null,
    /** A tap, a key or a stroke on the screen: Ruby's quiet count starts over. */
    activity: call.activity,
    title: active ? 'Ruby' : noCall ? 'Scripted guide' : undefined,
    warning: live ? call.warning : text.warning,
    waiting: queued ? 'Sent when Ruby answers.' : null,
    call: { ...call, start: startCall },
  };
}
