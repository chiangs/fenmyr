import type { Hours } from '../engine/flow.ts';
import type { SimResult } from '../engine/simulate.ts';
import { type Base, loadOf, type Tried } from './guessMoves.ts';
import { CLEAR_SAVING, clear, pairTypicals, typicalOf, typicals } from './simPaired.ts';

// When a way of trying a guess can stop before all of the result's runs are made: once no runs still to come could make it
// change the result, whatever they did, so that what it is said to do is what all the runs would say. The rules it is judged
// by are counts and middle pairs (guessMoves.ts, simPaired.ts), and each has a bound: a side wins more than 6 in 10 pairs
// only if it could with every pair still to come going its way, and the middle pair could meet a mark only if some run
// could sit there that meets it, a run already made or one still to come with any value at all. A line grows in at least 9
// of 10 runs, so one that has failed to in more than a tenth of them already can't, and one that hasn't failed to can't stop
// until a tenth of the runs are made. Each bound gives the runs still to come every chance, so a way stopped early is one
// all the runs would also say makes no clear difference. One that could change the result is made on all of them, for what
// its words say. Pure.

/** What one run says that the rules read: the time a typical case took, and for each person with a line, their load and
 *  whether more reached them than they could take. */
export type Marks = { typical?: Hours; load: Map<string, number>; grew: Set<string> };

export function marksOf(r: SimResult, end: string | null): Marks {
  const load = new Map<string, number>();
  const grew = new Set<string>();
  for (const q of r.queues) {
    const l = loadOf(r, q.person);
    if (l !== undefined) load.set(q.person, l);
    if (q.reachedPerWeek > q.canTakePerWeek) grew.add(q.person);
  }
  const typical = typicalOf(r, end);
  return { ...(typical === undefined ? {} : { typical }), load, grew };
}

// a value of a pair, and the typical time of the base in it
type Pair = { v: number; was: number };

// whether `wins` of the pairs made, and every one of `left` still to come, could win more than 6 in 10
const countCould = (wins: number, made: number, left: number): boolean => clear(wins + left, made + left);

// whether the middle of the pairs, `made` in the order of their values and `left` still to come with typical times at least
// `least`, could be one that `meets`, which is easier the larger the value when `up`: with any of those to come left out,
// and the rest placed below it, at it or above it as suits
function middleCould(made: readonly Pair[], left: number, least: number, meets: (p: Pair) => boolean, up: boolean) {
  const n = made.length;
  for (let all = Math.max(1, n); all <= n + left; all++) {
    const middle = Math.max(1, Math.ceil(all / 2)) - 1;
    const more = all - n;
    // one made already at the middle, with as many to come below it as puts it there
    if (made.slice(Math.max(0, middle - more), middle + 1).some(meets)) return true;
    // one to come at the middle, with `below` of those made under it, so its value is between theirs and the next
    if (more === 0) continue;
    for (let below = Math.max(0, middle - more + 1); below <= Math.min(n, middle); below++) {
      const v = up ? (made[below]?.v ?? Number.POSITIVE_INFINITY) : (made[below - 1]?.v ?? Number.NEGATIVE_INFINITY);
      if (meets({ v, was: least })) return true;
    }
  }
  return false;
}

const byValue = (pairs: Pair[]): Pair[] => pairs.toSorted((a, b) => a.v - b.v);

// whether a typical case could come out clearly faster (1) or slower (-1) over all the runs
function timeCould(base: readonly Marks[], trial: readonly Marks[], total: number, sign: 1 | -1): boolean {
  const made: Pair[] = [];
  for (const [i, t] of trial.entries()) {
    const was = base[i]?.typical;
    if (was !== undefined && t.typical !== undefined) made.push({ v: was - t.typical, was });
  }
  const to = base.slice(trial.length, total).flatMap(m => (m.typical === undefined ? [] : [m.typical]));
  const wins = made.filter(p => sign * p.v > 0).length;
  return (
    countCould(wins, made.length, to.length) &&
    middleCould(byValue(made), to.length, Math.min(...to), p => sign * p.v >= CLEAR_SAVING * p.was, sign === 1)
  );
}

// whether `person`'s line could start or stop growing over all the runs: it does so as the headline's runs say it does, the
// runs could say otherwise of it, and its load could move that way clearly
function lineCould(seen: Seen, trial: readonly Marks[], total: number, person: string): boolean {
  const was = seen.grows(person);
  if (was !== seen.headline.includes(person)) return false;
  const grew = trial.filter(m => m.grew.has(person)).length;
  const could = was ? grew * 10 < total * 9 : (grew + total - trial.length) * 10 >= total * 9;
  if (!could) return false;
  const loads = seen.marks.map(m => m.load.get(person));
  // someone with no line in the base, given one by the try, has moved whichever way it went
  if (loads.every(l => l === undefined)) return true;
  const sign = was ? -1 : 1;
  const made: Pair[] = [];
  for (const [i, m] of trial.entries()) {
    const [a, b] = [loads[i], m.load.get(person)];
    if (a !== undefined && b !== undefined) made.push({ v: (sign * (b - a)) / a, was: a });
  }
  const left = loads.slice(trial.length, total).filter(l => l !== undefined).length;
  const wins = made.filter(p => p.v > 0).length;
  return countCould(wins, made.length, left) && middleCould(byValue(made), left, 0, p => p.v >= CLEAR_SAVING, true);
}

/** What the runs of a way are judged against: the marks of each of the base's runs, whether a person's line grows in them,
 *  and the people whose lines the headline says grow. */
export type Seen = { marks: Marks[]; grows: (person: string) => boolean; headline: string[] };

export function seenOf(base: Base): Seen {
  const grows = new Set(base.runs.over.people.filter(p => p.growing).map(p => p.person));
  return {
    marks: base.runs.results.map(r => marksOf(r, base.end)),
    grows: person => grows.has(person),
    headline: base.headline.kind === 'grows' ? base.headline.people : [],
  };
}

/** Whether the runs still to come, of `total`, could make the way whose first runs gave `trial` change the result. */
export function couldChange(seen: Seen, trial: readonly Marks[], total: number): boolean {
  if (trial.length >= total) return false;
  // someone no run has shown a line for yet could still have one that grows in 9 of 10
  if (trial.length * 10 <= total) return true;
  const people = new Set([...seen.marks, ...trial].flatMap(m => [...m.load.keys(), ...m.grew]));
  for (const person of people) if (lineCould(seen, trial, total, person)) return true;
  return timeCould(seen.marks, trial, total, 1) || timeCould(seen.marks, trial, total, -1);
}

/** What a way stopped early did, which all its runs would say too: no line started or stopped, and no clear difference to a
 *  typical case, with how much the middle of the pairs so far saves. */
export function triedSoFar(base: Base, trial: readonly Marks[]): Tried {
  const paired = pairTypicals(
    typicals(base.runs, base.end).slice(0, trial.length),
    trial.map(m => m.typical),
  );
  return {
    runs: trial.length,
    started: [],
    stopped: [],
    queue: base.headline,
    queueMoved: false,
    sure: paired.runs > 0 ? 'same' : 'unknown',
    ...(paired.saved ? { saved: paired.saved.middle } : {}),
    ...(paired.middleWas === undefined ? {} : { was: paired.middleWas }),
  };
}
