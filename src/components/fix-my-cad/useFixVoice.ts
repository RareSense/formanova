/**
 * Puts the live Ruby call on the Fix My CAD screen: what her tools may show,
 * the Yes / No card, and what the panel says. Only a tap here adds a change.
 * When the call is not live the panel falls back to the typed guide.
 */
import { useEffect, useRef, useState } from 'react';

import type { CadRingVersion } from '@/lib/cad-versions-api';
import { addedLabel, buildCallContext, photoLabel } from '@/lib/fix-my-cad/call-context';
import type { RequestFacts } from '@/lib/fix-my-cad/facts';
import { EXTRA_TOOLS, type FixScreenControls, type FixView } from '@/lib/fix-my-cad/fix-tools';
import type { GuideChoiceId, GuideLine } from '@/lib/fix-my-cad/guide';
import type { FixDraft } from '@/lib/fix-my-cad/storage';
import { useFixCall, type FixCallOptions } from '@/lib/fix-my-cad/useFixCall';
import { trackFixCadChangeDeclined } from '@/lib/posthog-events';
import type { SurfaceTool } from './MarkSurface';

export interface FixVoice {
  /** False while the price is still loading: the call waits for its facts. */
  ready: boolean;
  language: string;
  version: Partial<CadRingVersion>;
  priceCredits: number | null;
  creditsAvailable: number | null;
  createCall?: FixCallOptions['createCall'];
  createSession?: FixCallOptions['createSession'];
}

/** What the screen lends to the call. Showing only, plus the tap handler `add`. */
export interface VoiceScreen {
  voice?: FixVoice;
  facts: RequestFacts;
  versionName: string;
  photos: string[];
  /** The draft and the original request are in. */
  loaded: boolean;
  draft: FixDraft;
  marking: boolean;
  markCount: number;
  more: boolean;
  sheet: 'request' | 'changes' | 'send' | null;
  setSheet: (sheet: 'request' | 'send' | null) => void;
  setMore: (more: boolean) => void;
  setTool: (tool: SurfaceTool) => void;
  setThick: (thick: boolean) => void;
  /** Freezes the 3D view for drawing; false while the piece is loading. */
  freezeView: () => boolean;
  showLive: () => void;
  openPicture: (url: string) => void;
  turnView: (view: FixView) => boolean;
  add: (text: string) => void;
}

const RENDER_WAIT_MS = 60;
const BASIC_TOOLS = ['circle', 'arrow', 'point', 'undo'];

const FAILED: Record<string, string> = {
  mic_denied: 'Microphone not allowed. This is the typed guide.',
  mic_missing: 'No microphone found. This is the typed guide.',
};

export function useFixVoice(screen: VoiceScreen) {
  const [proposal, setProposal] = useState<string | null>(null);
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
    });
  };

  /** A new picture would throw away marks the user has not turned into a change yet. */
  const free = () => !now.current.markCount;

  const controls: FixScreenControls = {
    read: () => {
      const s = now.current;
      return {
        tools_visible: s.marking ? [...BASIC_TOOLS, ...(s.more ? EXTRA_TOOLS : [])] : [],
        changes_count: s.draft.changes.length,
        open_sheet: s.sheet,
        awaiting_tap: pending.current !== null,
      };
    },
    showView: (view) => {
      if (!free()) return false;
      now.current.setSheet(null);
      now.current.showLive();
      return now.current.turnView(view);
    },
    showDrawingTools: () => {
      now.current.setSheet(null);
      return now.current.marking || now.current.freezeView();
    },
    showExtraTool: (tool) => {
      if (!controls.showDrawingTools()) return false;
      now.current.setMore(true);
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
      pending.current = text;
      setProposal(text);
    },
    openRequest: () => {
      const s = now.current;
      s.setSheet('request');
      const value = (key: keyof RequestFacts) => s.draft.edits[key] || s.facts[key] || 'UNKNOWN';
      return {
        your_words: value('words'), piece: value('pieceType'), size_you_wrote: value('size'), metal_asked: value('metal'),
        weight_asked: value('weightAsked'), estimated_weight: s.facts.weightMade || 'UNKNOWN',
      };
    },
    openSend: () => now.current.setSheet('send'),
    rendered: () => new Promise((resolve) => setTimeout(resolve, RENDER_WAIT_MS)),
  };

  const call = useFixCall({
    language: screen.voice?.language ?? 'en',
    controls,
    getContext: context,
    createCall: screen.voice?.createCall,
    createSession: screen.voice?.createSession,
  });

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
  const live = call.status === 'live';
  const { note } = call;
  useEffect(() => {
    const was = before.current;
    before.current = { changes: counts.changes, pictures: counts.pictures, marks: counts.marks };
    if (!live) return;
    if (counts.changes > was.changes) note(`The user tapped Yes. Change ${counts.changes} was added.`);
    if (counts.changes < was.changes) note(`The user removed a change. ${counts.changes} remain.`);
    if (counts.pictures > was.pictures) note(`The user added photo ${counts.pictures}. You cannot see it.`);
    if (counts.marks && !was.marks) note('The user drew a mark. You cannot see it; ask what is wrong there.');
  }, [counts.changes, counts.pictures, counts.marks, live, note]);

  const line: GuideLine = proposal
    ? { say: `Add this change: "${proposal}"?`, choices: [{ id: 'yes', label: 'Yes, add it' }, { id: 'no', label: 'No' }] }
    : {
      say: call.caption || 'Ruby is on the line.',
      choices: screen.marking ? [{ id: 'turn', label: 'Back to the 3D piece' }] : [{ id: 'show', label: 'Let me show you' }],
    };

  /** The panel's buttons during a call. These taps are the only thing that adds. */
  const choose = (id: GuideChoiceId) => {
    call.clearWarning();
    if (id === 'yes' && proposal) {
      now.current.add(proposal);
      setProposal(null);
      now.current.showLive();
    } else if (id === 'no') {
      trackFixCadChangeDeclined();
      setProposal(null);
      note('The user tapped No. Nothing was added.');
    } else if (id === 'show') {
      if (now.current.freezeView()) note('The user opened the drawing tools.');
    } else if (id === 'turn') {
      now.current.showLive();
    }
  };

  const fallback = call.status === 'connecting'
    ? 'Calling Ruby. You can type here meanwhile.'
    : call.status === 'failed'
      ? FAILED[call.error ?? ''] ?? 'The call is not available. This is the typed guide.'
      : call.status === 'ended' ? 'Call ended. This is the typed guide.' : undefined;

  return { live, call, line, choose, fallback };
}
