import type { Hours } from '../engine/flow.ts';
import { nearest, type Spread } from '../engine/overRuns.ts';
import type { SimResult } from '../engine/simulate.ts';
import type { Done } from './simDone.ts';

// How sure Simulate is that a change makes a difference. Run number n of a change has the same ideas and the same luck as run
// number n of the process as it is now, so each pair of runs differs only by the change. Counting in how many pairs the change
// came out faster, and in how many slower, says more than two middle figures do: one can be a hair under the other and the
// change still help in half the runs and hurt in the other half. How much each pair saves says how far it helps. Pure, so Node
// can read it.

/** Whether `wins` of `runs` pairs are enough to call a side the winner: more than 6 in 10. Between 4 and 6 in 10 is no clear
 *  difference, whatever the middle figures read. Whole numbers, so 60 of 100 is not enough and 61 is. */
export const clear = (wins: number, runs: number): boolean => runs > 0 && wins * 10 > runs * 6;

/** The least share of a typical case's time a change has to save in the middle pair of runs to be clearly faster, or to add to
 *  be clearly slower. Winning more pairs only says which way a change goes, not how far: one that saves ten minutes in every
 *  run wins as often as one that saves a week, and a saving that small is lost in what the model can't know. 5% is a starting
 *  point, which should become a control if people disagree with it. */
export const CLEAR_SAVING = 0.05;

/** The time a typical case took in run `r`, of the cases that reach `end` (every case that reaches one when it is none); none
 *  when no such case finished. It is worked out as the figures work it out, so the two agree. */
export function typicalOf(r: SimResult, end: string | null): Hours | undefined {
  const hours = r.cases.flatMap(c =>
    c.end !== undefined && c.hours !== undefined && (end === null || c.end === end) ? [c.hours] : [],
  );
  return nearest(
    hours.toSorted((a, b) => a - b),
    50,
  );
}

const typicalsOf = ({ results }: Done, end: string | null): (Hours | undefined)[] =>
  results.map(r => typicalOf(r, end));

const kept = new WeakMap<Done, Map<string | null, (Hours | undefined)[]>>();
/** The typical time of each run of `done`, worked out once for the runs of a flow and an end, since a page asks at every
 *  draw. */
export function typicals(done: Done, end: string | null): (Hours | undefined)[] {
  const byEnd = kept.get(done) ?? new Map<string | null, (Hours | undefined)[]>();
  kept.set(done, byEnd);
  const got = byEnd.get(end) ?? typicalsOf(done, end);
  byEnd.set(end, got);
  return got;
}

/** How many of the `runs` that have a typical time on both sides the change took less in, and more in; and the hours it saved
 *  in a pair, less in a pair it took longer in, over the pairs (the middle pair's and the range 8 in 10 fall in) with the
 *  typical time of the process as it is now in the middle pair. None of those with no pair. */
export type Paired = { faster: number; slower: number; runs: number; saved?: Spread; middleWas?: Hours };

/** Each run of `other` set beside the same run of `now`, for the cases that reach `end`. */
export const pairOf = (now: Done, other: Done, end: string | null): Paired =>
  pairTypicals(typicals(now, end), typicals(other, end));

/** The typical time of each run of one side, `b`, set beside the same run's of the other, `a`. */
export function pairTypicals(a: readonly (Hours | undefined)[], b: readonly (Hours | undefined)[]): Paired {
  let [faster, slower, runs] = [0, 0, 0];
  const pairs: { saves: Hours; was: Hours; run: number }[] = [];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const [was, is] = [a[i], b[i]];
    if (was === undefined || is === undefined) continue;
    runs++;
    pairs.push({ saves: was - is, was, run: i });
    if (is < was) faster++;
    else if (is > was) slower++;
  }
  // in the order of what each saves, as the figures put runs in order, so the middle pair is the one a range is told around
  const sorted = pairs.toSorted((x, y) => x.saves - y.saves || x.run - y.run);
  const [middle, low, high] = [50, 10, 90].map(p => nearest(sorted, p));
  if (!middle || !low || !high) return { faster, slower, runs };
  return {
    faster,
    slower,
    runs,
    saved: { middle: middle.saves, low: low.saves, high: high.saves },
    middleWas: middle.was,
  };
}

// the middle pair saves (or, with -1, adds) at least CLEAR_SAVING of the typical time in it
const farEnough = ({ saved, middleWas }: Paired, sign: 1 | -1): boolean =>
  saved !== undefined && middleWas !== undefined && sign * saved.middle >= CLEAR_SAVING * middleWas;

export type Sure = { kind: 'faster' | 'slower' | 'same' | 'unknown'; words: string };

/** What the pairs say, in words: "Faster in 96 of 100 runs" when the change won more than 6 in 10 of the pairs and the middle
 *  pair saves at least CLEAR_SAVING of its typical time, "Slower in 100 of 100 runs" the other way round, "No clear difference"
 *  otherwise, or "Nothing to compare" when no run has a time on both sides. */
export function sureOf(paired: Paired): Sure {
  const { faster, slower, runs } = paired;
  if (runs === 0) return { kind: 'unknown', words: 'Nothing to compare' };
  const of = `of ${runs} ${runs === 1 ? 'run' : 'runs'}`;
  if (clear(faster, runs) && farEnough(paired, 1)) return { kind: 'faster', words: `Faster in ${faster} ${of}` };
  if (clear(slower, runs) && farEnough(paired, -1)) return { kind: 'slower', words: `Slower in ${slower} ${of}` };
  return { kind: 'same', words: 'No clear difference' };
}
