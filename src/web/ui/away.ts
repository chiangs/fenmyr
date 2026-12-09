// "Away" says nobody is looking: the page is hidden, the window has been without focus for a while, or the focused
// window has had no input for a long time. Decorative motion rests while it is on, one cycle at a time so nothing snaps.
import { $, cardsEl, stage, wires, world } from '../core/dom.ts';
import { whenSaved } from '../core/history.ts';
import { appState } from '../core/state.ts';
import { restFor } from './awayRests.ts';

export const AWAY_BLUR_MS = 10_000;
export const AWAY_IDLE_MS = 180_000;

let away = false;
let blurredAt: number | null = null;
let timer = 0;
const listeners: Array<(on: boolean) => void> = [];

export const isAway = () => away;

export function onAway(fn: (on: boolean) => void) {
  listeners.push(fn);
}

// The frame loop below runs only after something woke it, and for this long after the last wake, so what the bars follow
// settles: the view's own timer takes the `moving` class off 300 ms after the last step of a zoom, which is a change in
// itself and wakes it again. Half a second also covers the gap between a change and its first drawn frame.
export const NUDGE_MS = 500;
const ticks: Array<() => void> = [];
let lookFrame = 0;
let nudgedUntil = 0;

// A glide that is still on its way moves what the ticks follow in every frame, whoever started it and wherever it is.
const gliding = () => document.getAnimations().some(a => a instanceof CSSTransition && a.playState === 'running');

function lookTick() {
  lookFrame = 0;
  for (const tick of ticks) tick();
  if (performance.now() < nudgedUntil || gliding()) lookOn();
}

function lookOn() {
  // animates in JS: placing the resize corner and the bars follows cards that other code moves, so it reads them every frame, but only after input, a resize, a change to the board's elements or a transition has woken it, and for half a second after the last of them
  if (!lookFrame) lookFrame = requestAnimationFrame(lookTick);
}

/** Runs `tick` every frame, in the order these were added, from a wake until the board has settled after it. */
export function whileLooking(tick: () => void) {
  ticks.push(tick);
  nudge();
}

/** Something that the bars follow may have changed, so the frame loop runs for a moment, watched or away. */
export function nudge() {
  nudgedUntil = performance.now() + NUDGE_MS;
  lookOn();
}

// someone is back: the first frame puts the corner and the bars where the board has them now
onAway(on => {
  if (!on) nudge();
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

// what rests is the table in awayRests.ts, which tools/idle-check.ts reads too
const decorative = (name: string, el: Element) => {
  const rest = restFor(name);
  return !!rest && (!rest.on || el.matches(rest.on));
};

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

// What wakes the frame loop. Input, a resize and a transition starting each say so themselves. A change to the board's
// elements may come from no event at all (Myra's changes, Undo, a layout pass, a board that opens), so the cards, the
// wires, the view and the stage's classes are watched. What the ticks write is left out: the resize corner and the turn
// dot sit in #world, and the bars and overlays beside the stage, so watching them would keep the loop going for ever.
function watchBoard() {
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'keyup'])
    addEventListener(type, nudge, { capture: true, passive: true });
  addEventListener('resize', nudge);
  // a card that glides to its place sends word as it starts, and as it arrives or is cut short (Myra's moves glide for
  // 0.6 s, which she ends by clearing it at 0.65 s); the frame loop itself carries on while one is under way
  for (const type of ['transitionrun', 'transitionend', 'transitioncancel']) addEventListener(type, nudge, true);
  // a title takes the size of its words, which a font that has just loaded changes
  document.fonts.addEventListener('loadingdone', nudge);
  const watch = new MutationObserver(records => {
    // a card's own attributes and the list of cards, not what is drawn inside a card
    if (records.some(r => (r.type === 'childList' ? r.target === cardsEl : r.target.parentNode === cardsEl))) nudge();
  });
  watch.observe(cardsEl, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class'] });
  const flat = new MutationObserver(nudge);
  flat.observe(wires, { subtree: true, childList: true, attributes: true });
  flat.observe(world, { attributes: true });
  flat.observe(stage, { attributes: true, attributeFilter: ['class'] });
  // a theme, a mode or a layout set by code is a class on <body>, which can change the size of what the bars follow
  flat.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // code that wants the bar built again on the next frame (a picker that opens, a crop, a tag) empties its key, and the
  // frame that builds it writes the key back, which is not a wish for another
  const bar = $('selbar');
  new MutationObserver(() => {
    if (bar.dataset.key === '') nudge();
  }).observe(bar, { attributes: true, attributeFilter: ['data-key'] });
}

export function initAway() {
  // whatever the bars and overlays draw from the board may have changed with it, card or not
  whenSaved(() => nudge());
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
  watchBoard();
  onAway(on => {
    generation++;
    if (on) void rest(generation);
    else wake();
  });
  awayCheck();
}
