// When one Myra's canvas is drawn. She has four states: off (her canvas isn't on screen, so nothing is scheduled),
// moving (something she shows follows the clock, so about 30 frames a second), still (nothing does, so one frame, then
// another only when her eyes shut or open, or when something about her changes) and held (nobody is looking and she has
// settled, so nothing is scheduled until something changes her, or someone comes back). Whatever changes her calls
// poke().

import { onAway } from './ui/away.ts';

// 32 ms is plenty for chunky pixels. A timer, then one frame request, wakes the page 30 times a second instead of at
// every vsync, and lands her on every second vsync at 60 Hz, as drawing her once 32 ms had passed always did.
const FRAME_MS = 32;
// her eyes are shut for the last 0.15 s of every 3.3 s
const BLINK_EVERY = 3.3;
const BLINK_AT = 3.15;

export const blinking = (t: number) => t % BLINK_EVERY > BLINK_AT;
// ms until a still Myra's eyes next shut or open, the only thing that can change her
const untilBlinkChanges = (t: number) => {
  const p = t % BLINK_EVERY;
  return ((p < BLINK_AT ? BLINK_AT : BLINK_EVERY) - p) * 1000 + 1;
};

const pokes = new Set<() => void>();
/** Wakes every Myra, for a change that reaches all of them, such as how lively she is. */
export const pokeGoos = () => {
  for (const poke of pokes) poke();
};

// she holds still while nobody is looking, and moves again the moment somebody is
onAway(() => pokeGoos());

/**
 * Draws one Myra on `canvas` while it is on screen. `draw` takes the frame's time on requestAnimationFrame's clock,
 * `still` says whether nothing she shows depends on that time, and `held` whether the frame just drawn is one she can
 * rest on until something changes her.
 */
export function gooLoop(
  canvas: HTMLCanvasElement,
  draw: (now: number) => void,
  still: () => boolean,
  held: () => boolean,
) {
  let seen = true,
    timer = 0,
    frameId = 0,
    drawnAt = -Infinity;
  // a timer first, so a moving Myra wakes the page 30 times a second and a still one not at all; a frame already asked for draws her
  const wake = (ms: number) => {
    clearTimeout(timer);
    if (frameId) return;
    timer = window.setTimeout(() => {
      timer = 0;
      // animates in JS: Myra is drawn on a canvas, a frame at a time, only while her canvas is shown and she moves
      frameId = requestAnimationFrame(run);
    }, ms);
  };
  const run = (now: number) => {
    frameId = 0;
    if (!seen) return;
    drawnAt = now;
    draw(now);
    if (!held()) wake(still() ? untilBlinkChanges(now / 1000) : FRAME_MS);
  };
  // soon, but never more than 30 frames a second, so a setter called every frame doesn't draw her faster than she moves
  const poke = () => {
    if (seen) wake(Math.max(0, FRAME_MS - (performance.now() - drawnAt)));
  };
  if (window.IntersectionObserver)
    new IntersectionObserver(es => {
      seen = es.at(-1)?.isIntersecting ?? seen;
      if (seen) poke();
      else {
        clearTimeout(timer);
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
    }).observe(canvas);
  pokes.add(poke);
  poke();
  return { poke };
}
