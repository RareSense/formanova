/**
 * The TYPED guide on the Improve My CAD screen.
 *
 * SWAP POINT for the real Ruby call: the screen only calls `guideLine` (what to
 * say and which buttons to show) and `guideReduce` (what a button, a typed
 * message or a new mark does). A live call replaces this file, not the screen.
 *
 * It is a script. It cannot see pictures, so it never describes one and never
 * words a change itself: it repeats the user's own words and asks yes or no.
 */
export type GuideStep = 'intro' | 'tell' | 'draw' | 'explain' | 'confirm' | 'reword' | 'added' | 'done';

export interface GuideState {
  step: GuideStep;
  /** A picture is frozen for drawing. */
  drawing: boolean;
  /** There is at least one mark on the frozen picture. */
  marked: boolean;
  /** The user's words waiting for a yes. */
  pending: string;
  /** The picture being marked is a photo, not the 3D view. */
  onPhoto: boolean;
}

export type GuideChoiceId = 'show' | 'tell' | 'turn' | 'yes' | 'no' | 'done' | 'picture' | 'undo';

export type GuideEvent =
  | { type: 'choose'; id: GuideChoiceId }
  | { type: 'typed'; text: string }
  | { type: 'marked' }
  | { type: 'unmarked' }
  | { type: 'photo' };

export type GuideEffect =
  | { type: 'freezeView' }
  | { type: 'showLive' }
  | { type: 'openPictures' }
  | { type: 'openChanges' }
  | { type: 'undo' }
  | { type: 'addChange'; text: string };

export const initialGuide: GuideState = { step: 'intro', drawing: false, marked: false, pending: '', onPhoto: false };

export interface GuideLine { say: string; choices: { id: GuideChoiceId; label: string }[] }

export function guideLine(state: GuideState, pieceType: string | null | undefined, changes = 0): GuideLine {
  const piece = pieceType && pieceType !== 'other' ? pieceType : 'your design';
  const named = piece === 'your design' ? piece : `your ${piece}`;
  const show = { id: 'show' as const, label: 'Yes, let me show you' };
  const mine = { id: 'done' as const, label: 'My changes' };
  const back = { id: 'turn' as const, label: state.onPhoto ? 'Back to the 3D piece' : 'Turn the piece again' };

  switch (state.step) {
    case 'intro':
      return {
        say: `Hi. This is ${named}. Turn it to the part you would like to change. Want to show me?`,
        choices: [show, { id: 'tell', label: 'No, I will just tell you' }, ...(changes ? [mine] : [])],
      };
    case 'tell':
      return {
        say: 'Type below, in your own words, what is wrong and how it should look.',
        choices: [{ id: 'show', label: 'Show you instead' }, { id: 'picture', label: 'Add a picture' }],
      };
    case 'draw':
      return {
        say: state.onPhoto
          ? 'On your picture, circle the part you mean, draw an arrow, or tap the spot.'
          : 'Circle what is wrong, draw an arrow, or tap the exact spot.',
        choices: [back],
      };
    case 'explain':
      return { say: 'Now type below: what is wrong there, and how should it look?', choices: [back] };
    case 'confirm':
      return {
        say: `Add this change: "${state.pending}"?`,
        choices: [
          { id: 'yes', label: 'Yes, add it' },
          { id: 'no', label: 'No' },
          ...(state.drawing ? [] : [{ id: 'show' as const, label: 'Show where first' }]),
        ],
      };
    case 'reword':
      return {
        say: 'Not added. Type it again the way you mean it.',
        choices: state.drawing ? [{ id: 'undo', label: 'Undo my mark' }, back] : [{ id: 'show', label: 'Show you instead' }],
      };
    case 'added':
      return { say: 'Added. Is there anything else?', choices: [show, { id: 'done', label: 'No, that is all' }] };
    case 'done':
      return {
        say: 'Here are your changes. When they look right, press "Send my changes".',
        choices: [{ id: 'show', label: 'Add one more' }, mine],
      };
  }
}

type Result = { state: GuideState; effects: GuideEffect[] };

export function guideReduce(state: GuideState, event: GuideEvent): Result {
  const stay: Result = { state, effects: [] };
  const live = { ...initialGuide };

  if (event.type === 'photo') {
    return { state: { ...live, step: 'draw', drawing: true, onPhoto: true, pending: state.pending }, effects: [] };
  }
  if (event.type === 'marked') {
    const step = state.pending ? 'confirm' : state.step === 'draw' ? 'explain' : state.step;
    return { state: { ...state, marked: true, step }, effects: [] };
  }
  if (event.type === 'unmarked') {
    const step = state.step === 'explain' || state.step === 'confirm' ? 'draw' : state.step;
    return { state: { ...state, marked: false, step }, effects: [] };
  }
  if (event.type === 'typed') {
    const text = event.text.trim();
    return text ? { state: { ...state, step: 'confirm', pending: text }, effects: [] } : stay;
  }

  switch (event.id) {
    case 'show':
      return {
        state: { ...live, step: 'draw', drawing: true, pending: state.pending },
        effects: [{ type: 'freezeView' }],
      };
    case 'tell':
      return { state: { ...live, step: 'tell' }, effects: [] };
    case 'turn':
      return { state: live, effects: [{ type: 'showLive' }] };
    case 'yes':
      return state.step === 'confirm'
        ? { state: { ...live, step: 'added' }, effects: [{ type: 'addChange', text: state.pending }, { type: 'showLive' }] }
        : stay;
    case 'no':
      return { state: { ...state, step: 'reword', pending: '' }, effects: [] };
    case 'done':
      return { state: { ...live, step: 'done' }, effects: [{ type: 'openChanges' }] };
    case 'picture':
      return { state, effects: [{ type: 'openPictures' }] };
    case 'undo':
      return { state, effects: [{ type: 'undo' }] };
  }
}
