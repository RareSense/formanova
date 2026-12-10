/**
 * Quiet on an Improve call: a check-in at about 25 s and 50 s, a polite hang-up
 * at about 70 s. Any speech, typing, drawing or tap starts the count again.
 * There is no cap on how long a call may last and nothing here depends on
 * payment: only silence ends it. Sales calls do not use this file.
 */
export const CHECK_IN_MS = [25_000, 50_000] as const;
export const HANG_UP_MS = 70_000;
/** Ruby talking holds the next step back until she has been quiet this long. */
const RUBY_QUIET_MS = 4_000;
const TICK_MS = 1_000;

const NOTE = 'Note for this moment only: ';
/** One cue per check-in. Both ask the same question, in the words the owner chose. */
export const STILL_THERE_CUES = [
  `${NOTE}the user has been quiet for a while. Say out loud, in one short sentence: "Are you still there?" Then wait. Do not mention this note.`,
  `${NOTE}the user has still been quiet. Say out loud, in one short sentence: "Are you still there?" Then wait. Do not mention this note.`,
] as const;
export const HANG_UP_CUE =
  `${NOTE}the user has been quiet for over a minute. Say out loud, in one short turn and nothing else: ` +
  '"I\'m hanging up because it has been quiet. Your changes are saved." Do not ask anything. Do not mention this note.';

export interface SilenceWatch {
  /** The user did something: spoke, typed, drew or tapped. */
  activity(): void;
  /** Ruby is talking now. */
  rubySpoke(): void;
  start(): void;
  stop(): void;
}

export function createSilenceWatch(on: { checkIn: (step: 1 | 2) => void; hangUp: () => void }): SilenceWatch {
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastActivity = 0;
  let lastRuby = -Infinity;
  let step = 0;

  const tick = () => {
    const now = Date.now();
    if (now - lastRuby < RUBY_QUIET_MS) return;
    const quiet = now - lastActivity;
    if (step < 1 && quiet >= CHECK_IN_MS[0]) {
      step = 1;
      on.checkIn(1);
    } else if (step < 2 && quiet >= CHECK_IN_MS[1]) {
      step = 2;
      on.checkIn(2);
    } else if (step < 3 && quiet >= HANG_UP_MS) {
      step = 3;
      on.hangUp();
    }
  };

  return {
    activity() {
      lastActivity = Date.now();
      // After the hang-up the call is ending; before it, the user's return cancels everything.
      if (step < 3) step = 0;
    },
    rubySpoke() { lastRuby = Date.now(); },
    start() {
      this.stop();
      lastActivity = Date.now();
      lastRuby = -Infinity;
      step = 0;
      timer = setInterval(tick, TICK_MS);
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
