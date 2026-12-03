// What the tour works out without the page, so a plain Node test can check it: which steps show and what the counter says.

export type Counts = { cards: number; tray: number; screens: number; trayShown: number };
export type TourContext = { canThink: boolean; proto: boolean };
type Side = 'top' | 'bottom' | 'left' | 'right';
export type TourStep = {
  id: string;
  // the target; null is a centred card
  el: string | null;
  // used when el isn't visible, such as ··· when the tool is tucked
  fallback?: string;
  // a preference, not a rule
  prefer?: Side;
  // false skips the step
  when?: (c: TourContext) => boolean;
  text: string | ((c: TourContext) => string);
  // ready gates the try-it line: it is about the board, not the context, so it reads the counts too
  try?: {
    text: string;
    ready?: (now: Counts, c: TourContext) => boolean;
    done: (from: Counts, now: Counts) => boolean;
  };
};
export type Aim = { kind: 'skip' } | { kind: 'centre' } | { kind: 'ring'; sel: string };

export const textOf = (st: TourStep, c: TourContext) => (typeof st.text === 'string' ? st.text : st.text(c));

/** What a step points at now. `visible` says whether a selector finds an element that can be seen. */
export function aimOf(st: TourStep, c: TourContext, visible: (sel: string) => boolean): Aim {
  if (st.when && !st.when(c)) return { kind: 'skip' };
  if (st.el === null) return { kind: 'centre' };
  if (visible(st.el)) return { kind: 'ring', sel: st.el };
  if (st.fallback && visible(st.fallback)) return { kind: 'ring', sel: st.fallback };
  return { kind: 'skip' };
}

/** The indexes of the steps that will show, in order. */
export const shownSteps = (table: readonly TourStep[], c: TourContext, visible: (sel: string) => boolean) =>
  table.flatMap((st, i) => (aimOf(st, c, visible).kind === 'skip' ? [] : [i]));

/** The "n of N" line for step `at`, counting only the steps that show. */
export const counterOf = (shown: readonly number[], at: number) => `${shown.indexOf(at) + 1} of ${shown.length}`;

/** The next step that shows after `at` (dir 1) or before it (dir -1), or undefined when there is none. */
export const nextShown = (shown: readonly number[], at: number, dir: 1 | -1) =>
  dir === 1 ? shown.find(i => i > at) : shown.findLast(i => i < at);
