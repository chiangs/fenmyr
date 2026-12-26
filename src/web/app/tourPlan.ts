import type { Lack } from '../myra/canThink.ts';
import type { Foldable } from '../proto/fit.ts';
// What the tour works out without the page, so a plain Node test can check it: which steps show and what the counter says.

export type Counts = { cards: number; wires: number; tray: number; chat: boolean };
// controls: a React prototype, the only kind whose preview can have them
export type TourContext = { lacks: Lack | null; proto: boolean; controls: boolean };
type Side = 'top' | 'bottom' | 'left' | 'right';
export type TourStep = {
  id: string;
  // the target; null is a centred card
  el: string | null;
  // where the same target is when the layout moves it (the rail its column folds into), tried before the fallback
  also?: string;
  // used when el isn't visible; null is a centred card
  fallback?: string | null;
  // a preference, not a rule
  prefer?: Side;
  // the prototype board's column the target is in: folded, it opens for the step and folds back after
  column?: Foldable;
  // false skips the step
  when?: (c: TourContext) => boolean;
  text: string | ((c: TourContext) => string);
  // said before the text when the ring is on `also`, where what the text names is out of sight
  folded?: string;
  // ready gates the try-it line: it is about the board, not the context, so it reads the counts too
  try?: {
    text: string;
    ready?: (now: Counts, c: TourContext) => boolean;
    done: (from: Counts, now: Counts) => boolean;
  };
};
/** One of /learn's short walks. `word` is what /learn takes to open it, and `built` marks one that reads best once there is a
 *  build to look at. */
export type Chapter = { word: string; name: string; built?: true; steps: readonly TourStep[] };
export type Aim = { kind: 'skip' } | { kind: 'centre' } | { kind: 'ring'; sel: string };

export const textOf = (st: TourStep, c: TourContext) => (typeof st.text === 'string' ? st.text : st.text(c));

/** What a step points at now. `visible` says whether a selector finds an element that can be seen. */
export function aimOf(st: TourStep, c: TourContext, visible: (sel: string) => boolean): Aim {
  if (st.when && !st.when(c)) return { kind: 'skip' };
  if (st.el === null) return { kind: 'centre' };
  if (visible(st.el)) return { kind: 'ring', sel: st.el };
  if (st.also && visible(st.also)) return { kind: 'ring', sel: st.also };
  if (st.fallback === null) return { kind: 'centre' };
  if (st.fallback && visible(st.fallback)) return { kind: 'ring', sel: st.fallback };
  return { kind: 'skip' };
}

/** The step's words for where it points now. */
export function wordsOf(st: TourStep, c: TourContext, visible: (sel: string) => boolean) {
  const aim = aimOf(st, c, visible),
    away = aim.kind === 'ring' && aim.sel === st.also;
  return away && st.folded ? `${st.folded} ${textOf(st, c)}` : textOf(st, c);
}

/** The indexes of the steps that will show, in order. */
export const shownSteps = (table: readonly TourStep[], c: TourContext, visible: (sel: string) => boolean) =>
  table.flatMap((st, i) => (aimOf(st, c, visible).kind === 'skip' ? [] : [i]));

/** The "n of N" line for step `at`, counting only the steps that show. */
export const counterOf = (shown: readonly number[], at: number) => `${shown.indexOf(at) + 1} of ${shown.length}`;

/** The next step that shows after `at` (dir 1) or before it (dir -1), or undefined when there is none. */
export const nextShown = (shown: readonly number[], at: number, dir: 1 | -1) =>
  dir === 1 ? shown.find(i => i > at) : shown.findLast(i => i < at);

/** The chapter that /learn's words ask for: by its word first, then by its name. */
export function chapterNamed(chapters: readonly Chapter[], words: string) {
  // a keyboard types a straight apostrophe where a name has a curly one
  const plain = (s: string) => s.trim().toLowerCase().replaceAll('’', "'"),
    asked = plain(words);
  return chapters.find(c => c.word === asked) ?? chapters.find(c => plain(c.name) === asked);
}

export const chapterAfter = (chapters: readonly Chapter[], c: Chapter): Chapter | undefined =>
  chapters[chapters.indexOf(c) + 1];

export type Box = { left: number; top: number; width: number; height: number };
type Size = { w: number; h: number };
const MARGIN = 16,
  GAP = 18;
const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
const within = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

/** Where the card goes beside the ring: the preferred side first, then the others by the room they have. The first side
 *  where the card fits inside the window with a margin and clears the ring wins; with none, the window's corner furthest
 *  from the ring. With no ring, the card is centred. */
export function placeCard(ring: Box | null, card: Size, win: Size, prefer?: Side): { x: number; y: number } {
  if (!ring) return { x: (win.w - card.w) / 2, y: (win.h - card.h) / 2 };
  const right = ring.left + ring.width,
    bottom = ring.top + ring.height;
  const room: Record<Side, number> = { left: ring.left, right: win.w - right, top: ring.top, bottom: win.h - bottom };
  const sides = (['left', 'right', 'top', 'bottom'] as const)
    .filter(s => s !== prefer)
    .sort((a, b) => room[b] - room[a]);
  // beside the ring, centred on the first 300 px of a tall target, slid along that edge to stay in the window
  const ys = within(ring.top + Math.min(ring.height, 300) / 2 - card.h / 2, MARGIN, win.h - card.h - MARGIN),
    xs = within(ring.left + ring.width / 2 - card.w / 2, MARGIN, win.w - card.w - MARGIN);
  const at: Record<Side, { x: number; y: number }> = {
    left: { x: ring.left - GAP - card.w, y: ys },
    right: { x: right + GAP, y: ys },
    top: { x: xs, y: ring.top - GAP - card.h },
    bottom: { x: xs, y: bottom + GAP },
  };
  const fits = (p: { x: number; y: number }) =>
    p.x >= MARGIN &&
    p.y >= MARGIN &&
    p.x + card.w <= win.w - MARGIN &&
    p.y + card.h <= win.h - MARGIN &&
    !overlaps({ left: p.x, top: p.y, width: card.w, height: card.h }, ring);
  for (const s of prefer ? [prefer, ...sides] : sides) {
    const p = at[s];
    if (fits(p)) return p;
  }
  const cx = ring.left + ring.width / 2,
    cy = ring.top + ring.height / 2,
    corners = [
      { x: MARGIN, y: MARGIN },
      { x: win.w - card.w - MARGIN, y: MARGIN },
      { x: MARGIN, y: win.h - card.h - MARGIN },
      { x: win.w - card.w - MARGIN, y: win.h - card.h - MARGIN },
    ];
  const far = (p: { x: number; y: number }) => Math.hypot(p.x + card.w / 2 - cx, p.y + card.h / 2 - cy);
  return corners.reduce((a, b) => (far(b) > far(a) ? b : a));
}
