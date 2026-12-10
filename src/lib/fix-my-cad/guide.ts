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
export type GuideStep = 'intro' | 'draw' | 'explain' | 'confirm' | 'reword' | 'added' | 'done';

export interface GuideState {
  step: GuideStep;
  /** A picture (the held 3D view or a photo) is being drawn on. */
  drawing: boolean;
  /** There is at least one mark on that picture. */
  marked: boolean;
  /** The user's words waiting for a yes. */
  pending: string;
  /** The picture being marked is a photo, not the 3D view. */
  onPhoto: boolean;
}

/** No choice holds or freezes the view: the screen holds it itself when the piece stops turning. */
export type GuideChoiceId = 'turn' | 'yes' | 'no' | 'done' | 'picture' | 'undo';

export type GuideEvent =
  | { type: 'choose'; id: GuideChoiceId }
  | { type: 'typed'; text: string }
  | { type: 'marked' }
  | { type: 'unmarked' }
  | { type: 'photo' };

export type GuideEffect =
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
  const picture = { id: 'picture' as const, label: 'Add a picture' };
  const mine = { id: 'done' as const, label: 'My changes' };
  const back = { id: 'turn' as const, label: state.onPhoto ? 'Back to the 3D piece' : 'Turn the piece again' };

  switch (state.step) {
    case 'intro':
      return {
        say: `Hi. This is ${named}. Turn it to the part you would like to change and stop: then circle it, `
          + 'draw an arrow or tap the spot. Or just type below what is wrong.',
        choices: [picture, ...(changes ? [mine] : [])],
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
        choices: [{ id: 'yes', label: 'Yes, add it' }, { id: 'no', label: 'No' }],
      };
    case 'reword':
      return {
        say: 'Not added. Type it again the way you mean it.',
        choices: state.drawing ? [{ id: 'undo', label: 'Undo my mark' }, back] : [picture],
      };
    case 'added':
      return {
        say: 'Added. Is there anything else? Turn the piece and draw on it, or type it.',
        choices: [{ id: 'done', label: 'No, that is all' }],
      };
    case 'done':
      return {
        say: 'Here are your changes. When they look right, press "Submit my changes". To add one more, draw or type it.',
        choices: [mine],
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
    // The first mark starts the drawing: there is no step before it.
    const step = state.pending ? 'confirm' : 'explain';
    return { state: { ...state, drawing: true, marked: true, step }, effects: [] };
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
