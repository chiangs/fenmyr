import type { Hours } from '../engine/flow.ts';
import { nearest } from '../engine/overRuns.ts';
import type { Done } from './simDone.ts';

// How sure Simulate is that a change makes a difference. Run number n of a change has the same ideas and the same luck as run
// number n of the process as it is now, so each pair of runs differs only by the change. Counting in how many pairs the change
// came out faster, and in how many slower, says more than two middle figures do: one can be a hair under the other and the
// change still help in half the runs and hurt in the other half. Pure, so Node can read it.

/** Whether `wins` of `runs` pairs are enough to call a side the winner: more than 6 in 10. Between 4 and 6 in 10 is no clear
 *  difference, whatever the middle figures read. Whole numbers, so 60 of 100 is not enough and 61 is. */
export const clear = (wins: number, runs: number): boolean => runs > 0 && wins * 10 > runs * 6;

/** The time a typical case took in each run, of the cases that reach `end` (every case that reaches one when it is none); none
 *  for a run in which no such case finished. It is worked out as the figures work it out, so the two agree. */
function typicalsOf({ results }: Done, end: string | null): (Hours | undefined)[] {
  return results.map(r => {
    const hours = r.cases.flatMap(c =>
      c.end !== undefined && c.hours !== undefined && (end === null || c.end === end) ? [c.hours] : [],
    );
    return nearest(
      hours.toSorted((a, b) => a - b),
      50,
    );
  });
}

// worked out once for the runs of a flow and an end, since a page asks at every draw
const kept = new WeakMap<Done, Map<string | null, (Hours | undefined)[]>>();
function typicals(done: Done, end: string | null): (Hours | undefined)[] {
  const byEnd = kept.get(done) ?? new Map<string | null, (Hours | undefined)[]>();
  kept.set(done, byEnd);
  const got = byEnd.get(end) ?? typicalsOf(done, end);
  byEnd.set(end, got);
  return got;
}

/** How many of the `runs` that have a typical time on both sides the change took less in, and more in. */
export type Paired = { faster: number; slower: number; runs: number };

/** Each run of `other` set beside the same run of `now`, for the cases that reach `end`. */
export function pairOf(now: Done, other: Done, end: string | null): Paired {
  const [a, b] = [typicals(now, end), typicals(other, end)];
  let [faster, slower, runs] = [0, 0, 0];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const [was, is] = [a[i], b[i]];
    if (was === undefined || is === undefined) continue;
    runs++;
    if (is < was) faster++;
    else if (is > was) slower++;
  }
  return { faster, slower, runs };
}

export type Sure = { kind: 'faster' | 'slower' | 'same' | 'unknown'; words: string };

/** What the pairs say, in words: "Faster in 96 of 100 runs", "Slower in 100 of 100 runs", "No clear difference" when neither side
 *  won more than 6 in 10 of the pairs, or "Nothing to compare" when no run has a time on both sides. */
export function sureOf({ faster, slower, runs }: Paired): Sure {
  if (runs === 0) return { kind: 'unknown', words: 'Nothing to compare' };
  const of = `of ${runs} ${runs === 1 ? 'run' : 'runs'}`;
  if (clear(faster, runs)) return { kind: 'faster', words: `Faster in ${faster} ${of}` };
  if (clear(slower, runs)) return { kind: 'slower', words: `Slower in ${slower} ${of}` };
  return { kind: 'same', words: 'No clear difference' };
}
