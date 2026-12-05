// "Away" says nobody is looking: the page is hidden, the window has been without focus for a while, or the focused
// window has had no input for a long time. Decorative motion rests while it is on, one cycle at a time so nothing snaps.
import { appState } from '../core/state.ts';

export const AWAY_BLUR_MS = 10_000;
export const AWAY_IDLE_MS = 180_000;

// the same stamps body.calm stops; the pill's busy looks (a timer ending, hurry) mean something and keep going. Her glow
// is three layers in the pill (the still shadow and the halo's two), whose animations are all named m-glow-, so it is
// those layers that the busy classes on the pill rule out
const STAMP_IMG = '.card.stamp .st img, .sp-grid img, .ws-ring img';
const IDLE_GLOW = '.m-pill:not(.glow-red, .glow-green, .hurry) > :is(.m-still, .m-halo)';

let away = false;
let blurredAt: number | null = null;
let timer = 0;
const listeners: Array<(on: boolean) => void> = [];

export const isAway = () => away;

export function onAway(fn: (on: boolean) => void) {
  listeners.push(fn);
}

// How long the frame loop below carries on after something on the board changed, with nobody looking. Half a second
// covers the gap between a change and its first drawn frame; a card that glides to its place sends word as it arrives
// or is cut short (initAway), which asks for one more run.
const NUDGE_MS = 500;
const ticks: Array<() => void> = [];
let lookFrame = 0;
let nudgedUntil = 0;

function lookTick() {
  lookFrame = 0;
  for (const tick of ticks) tick();
  if (!away || performance.now() < nudgedUntil) lookOn();
}

function lookOn() {
  // animates in JS: placing the resize corner and the bars follows cards that other code moves and no event says so, so it reads them every frame, but only while someone is looking or the board has just changed
  if (!lookFrame) lookFrame = requestAnimationFrame(lookTick);
}

/** Runs `tick` every frame, in the order these were added, while someone is looking and for a moment after a nudge. */
export function whileLooking(tick: () => void) {
  ticks.push(tick);
  lookOn();
}

/** Something on the board changed, so the frame loop runs a little longer even if nobody is looking. */
export function nudge() {
  nudgedUntil = performance.now() + NUDGE_MS;
  lookOn();
}

// someone is back: the first frame puts the corner and the bars where the board has them now
onAway(on => {
  if (!on) lookOn();
});

const answer = (now: number) =>
  document.hidden || (blurredAt !== null && now - blurredAt > AWAY_BLUR_MS) || now - appState.lastActive > AWAY_IDLE_MS;

// Works the answer out and tells the listeners if it changed. A clock decides it only while it is false, so that is the
// one time a single timer is armed, for the first moment it could turn true; while it is true only an event ends it.
export function awayCheck() {
  clearTimeout(timer);
  const now = Date.now();
  const next = answer(now);
  if (next !== away) {
    away = next;
    for (const fn of listeners) fn(away);
  }
  if (away) return;
  const flips = [appState.lastActive + AWAY_IDLE_MS];
  if (blurredAt !== null) flips.push(blurredAt + AWAY_BLUR_MS);
  timer = window.setTimeout(awayCheck, Math.min(...flips) - now + 1);
}

// idle.ts calls it after it has noted an input. While the window is blurred, input over it starts the grace again.
export function awayInput() {
  if (blurredAt !== null) blurredAt = Date.now();
  if (away) awayCheck();
}

// a test says the window lost focus this long ago
export function blurredAgo(ms: number) {
  blurredAt = Date.now() - ms;
}

type Cycler = { anim: CSSAnimation; effect: KeyframeEffect };
const held = new Set<CSSAnimation>();
let generation = 0;

const decorative = (name: string, el: Element) =>
  name === 'm-wobble' ||
  (name.startsWith('m-glow') ? el.matches(IDLE_GLOW) : name.startsWith('mv-') && el.matches(STAMP_IMG));

// the decorative animations that are running their endless cycle, or the ones drawn at rest under body.away
function decoratives(state: 'running' | 'finished'): Cycler[] {
  const found: Cycler[] = [];
  for (const anim of document.getAnimations()) {
    const effect = anim.effect;
    if (!(anim instanceof CSSAnimation) || !(effect instanceof KeyframeEffect) || anim.playState !== state) continue;
    const el = effect.target;
    const endless = effect.getComputedTiming().iterations === Infinity;
    if (el && endless === (state === 'running') && decorative(anim.animationName, el)) found.push({ anim, effect });
  }
  return found;
}

// Each running decorative animation plays out the cycle it is in and holds its last frame, which is its first as well.
// Once every one has stopped body.away goes on, and from then on a new one is drawn at its first frame and holds it.
async function rest(mine: number) {
  for (let batch = decoratives('running'); batch.length; batch = decoratives('running')) {
    for (const { anim, effect } of batch) {
      const cycle = Math.floor(effect.getComputedTiming().currentIteration ?? 0);
      effect.updateTiming({ iterations: cycle + 1, fill: 'forwards' });
      held.add(anim);
    }
    await Promise.allSettled(batch.map(b => b.anim.finished));
    if (mine !== generation) return;
  }
  document.body.classList.add('away');
}

// One that has stopped starts again from the first frame, where it holds, as a new animation would; one still on its
// way carries on from where it is. One that began under body.away is drawn at rest and has stopped too, and Chrome
// would carry its clock on from when it began, so it goes through the same restart. All of it comes before the class
// goes: reading an animation's state after that applies the style first, which sets such an animation running.
function wake() {
  for (const { anim } of decoratives('finished')) held.add(anim);
  for (const anim of held) {
    const stopped = anim.playState === 'finished';
    anim.effect?.updateTiming({ iterations: Infinity, fill: 'none' });
    if (stopped) anim.currentTime = 0;
  }
  held.clear();
  document.body.classList.remove('away');
}

export function initAway() {
  blurredAt = document.hasFocus() ? null : Date.now();
  addEventListener('blur', () => {
    blurredAt = Date.now();
    awayCheck();
  });
  // coming back to the window is as good as input: a click or Alt+Tab may send none of it to the page first
  addEventListener('focus', () => {
    blurredAt = null;
    appState.lastActive = Date.now();
    awayCheck();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) appState.lastActive = Date.now();
    awayCheck();
  });
  // A card that glides to its place can arrive after the loop has stopped, or be cut short where it is (Myra's moves are
  // drawn with a glide of 0.6 s, which she ends by clearing it at 0.65 s); the last frame puts the bars where it is.
  for (const type of ['transitionend', 'transitioncancel'])
    addEventListener(
      type,
      e => {
        if (e.target instanceof Element && e.target.closest('#cards')) nudge();
      },
      true,
    );
  addEventListener('resize', nudge);
  onAway(on => {
    generation++;
    if (on) void rest(generation);
    else wake();
  });
  awayCheck();
}
