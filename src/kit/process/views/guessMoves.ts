import type { Assumption } from '../engine/assumptions.ts';
import type { Hours } from '../engine/flow.ts';
import { nearest } from '../engine/overRuns.ts';
import type { SimResult } from '../engine/simulate.ts';
import { type Queue, sameQueue, waitsFor } from './headQueue.ts';
import type { Done } from './simDone.ts';
import { metOrder } from './simLines.ts';
import { CLEAR_SAVING, clear, pairOf, type Sure, sureOf } from './simPaired.ts';

// What a guess does to the result. Each way of trying it is run on the same run numbers as the runs of the flow as it is, so
// run n of each differs only by the guess, and the two are judged pair by pair with the rule a tried change is judged by
// (simPaired.ts): a guess could change the result when either way makes a typical case clearly faster or clearly slower, or
// clearly starts or stops a line growing. A line's change is clear when its people's load (what reaches them a week over what
// they can take) moves that way in more than 6 in 10 pairs and by CLEAR_SAVING of what it was in the middle pair, so a line
// that grows in about 9 of 10 runs, right at the mark for "keeps growing", is not said to stop for a nudge. The queue a way
// gives is the headline's, the one all the runs show, with only such clear changes made to it, so it never reads otherwise
// for luck. They are put in order of how far they move it: a queue that moves first, then what could change the result, then
// by how much the middle pair's typical time moves. Pure.

export type Dir = 'lower' | 'higher';

/** What a guess is judged against: the end the typical time is of, the queue the headline is about, from every run, and the
 *  runs of the flow as it is that each way of trying a guess is paired with, run for run. */
export type Base = { end: string | null; headline: Queue; runs: Done };

/** What a way of trying a guess, or of several together, did against the base: the people whose line would start or stop
 *  growing, clearly, with the queue it leaves and whether that moved it, what the pairs say of the typical time
 *  (simPaired.ts), and the hours the middle pair saves (less when it takes longer) of the hours the flow as it is took in that
 *  pair (`was`), none with no pair; and how many runs it was judged on, fewer than the base's when the rest could not have
 *  changed what it does (guessStop.ts). */
export type Tried = {
  runs: number;
  started: string[];
  stopped: string[];
  queue: Queue;
  queueMoved: boolean;
  sure: Sure['kind'];
  saved?: Hours;
  was?: Hours;
};

/** One way a guess was tried: which way, what it was set to, and what it did. */
export type Way = { dir: Dir; value: number; tried: Tried };

/** What was tried of a guess. `firstOnly` marks one of a flow with many guesses that moved the result too little in the first
 *  runs to be tried on the rest (guessRuns.ts), which is never said to change the result. */
export type Effect = { key: string; guess: Assumption; tried: Way[]; matters: boolean; firstOnly?: true };

/** The guesses that move the result most, tried together: each set the way that made a typical case take longest when tried
 *  alone (`slower`), or the way that made it quickest (`quicker`). */
export type Joint = {
  side: 'slower' | 'quicker';
  ways: { key: string; guess: Assumption; dir: Dir; value: number }[];
  tried: Tried;
  matters: boolean;
};

/** The guesses of a flow as they were tried, in the order of how far they move the result, and the biggest together. A flow
 *  with many guesses has `cap`: only the `kept` that moved the result most in the first `firstRuns` runs were tried on all
 *  `allRuns`. A flow whose count in progress is said has `settles`, how many cases it holds in progress once it has run long
 *  from empty, or `never` when its line keeps growing (settles.ts). */
export type Guessed = {
  end: string | null;
  headline: Queue;
  effects: Effect[];
  together: Joint[];
  cap?: { kept: number; firstRuns: number; allRuns: number };
  settles?: number | 'never';
};

/** Whether what a way did could change the result. */
export const changes = (t: Tried): boolean => t.queueMoved || t.sure === 'faster' || t.sure === 'slower';

/** The share of the middle pair's typical time a way saves, less when it adds; 0 with no pair. */
export const shiftOf = (t: Tried): number => (t.saved !== undefined && t.was ? t.saved / t.was : 0);

/** The load of a person with a line in a run: what reached them a week over what they can take. */
export function loadOf(r: SimResult, person: string): number | undefined {
  const q = r.queues.find(x => x.person === person);
  return q && q.canTakePerWeek > 0 ? q.reachedPerWeek / q.canTakePerWeek : undefined;
}

// whether a person's load moved up (1) or down (-1) clearly from the runs of `base` to the same runs of `trial`; a person
// with no line in the base, given a limit by the try, has moved whichever way it went
function loadMoved(base: Done, trial: Done, person: string, sign: 1 | -1): boolean {
  const pairs: number[] = [];
  let had = false;
  for (let i = 0; i < Math.min(base.results.length, trial.results.length); i++) {
    const [a, b] = [base.results[i], trial.results[i]].map(r => (r ? loadOf(r, person) : undefined));
    if (a !== undefined) had = true;
    if (a !== undefined && b !== undefined) pairs.push((sign * (b - a)) / a);
  }
  if (!had) return true;
  const middle = nearest(
    pairs.toSorted((x, y) => x - y),
    50,
  );
  return clear(pairs.filter(p => p > 0).length, pairs.length) && middle !== undefined && middle >= CLEAR_SAVING;
}

// the lines that `trial` would start and stop growing, in the order a case meets them: a line that grows in the headline and
// in the base's runs stops when it doesn't grow in the trial's and its load fell clearly, and one that doesn't starts the
// other way round; and the queue the headline is about as it would leave it
function queueAfter(base: Base, trial: Done): Pick<Tried, 'started' | 'stopped' | 'queue'> {
  const { headline, runs } = base;
  const grew = headline.kind === 'grows' ? headline.people : [];
  const grows = (d: Done, person: string) => d.over.people.find(p => p.person === person)?.growing === true;
  const order = metOrder(trial.flow);
  const at = (p: string) => (order.includes(p) ? order.indexOf(p) : order.length);
  const people = [...new Set([...runs.over.people, ...trial.over.people].map(p => p.person))].toSorted(
    (a, b) => at(a) - at(b),
  );
  const moved = people.filter(person => {
    const [inHeadline, was, is] = [grew.includes(person), grows(runs, person), grows(trial, person)];
    return was === inHeadline && is !== was && loadMoved(runs, trial, person, is ? 1 : -1);
  });
  const [started, stopped] = [moved.filter(p => !grew.includes(p)), moved.filter(p => grew.includes(p))];
  if (moved.length === 0) return { started, stopped, queue: headline };
  const now = people.filter(p => started.includes(p) || (grew.includes(p) && !stopped.includes(p)));
  if (now.length > 0) return { started, stopped, queue: { kind: 'grows', people: now } };
  const waits = waitsFor(trial.flow, trial.over);
  return { started, stopped, queue: waits ? { kind: 'waits', people: [waits.person] } : { kind: 'none', people: [] } };
}

/** What the runs `trial`, made on the same run numbers as the base's, did against it. */
export function triedOf(base: Base, trial: Done): Tried {
  const after = queueAfter(base, trial);
  const paired = pairOf(base.runs, trial, base.end);
  return {
    runs: trial.results.length,
    ...after,
    queueMoved: !sameQueue(base.headline, after.queue),
    sure: sureOf(paired).kind,
    ...(paired.saved ? { saved: paired.saved.middle } : {}),
    ...(paired.middleWas === undefined ? {} : { was: paired.middleWas }),
  };
}

// what moves the result further comes first: a queue that moved, then what could change the result, then the bigger shift
const further = (a: Tried, b: Tried): number =>
  Number(b.queueMoved) - Number(a.queueMoved) ||
  Number(changes(b)) - Number(changes(a)) ||
  Math.abs(shiftOf(b)) - Math.abs(shiftOf(a));

/** The way of trying `effect` that moves the result most, none when it was not tried. */
export const mostMoved = (effect: Effect): Way | undefined =>
  effect.tried.toSorted((a, b) => further(a.tried, b.tried))[0];

/** What was tried of a guess, `ways` being each way it was tried, on all the runs or on the first only. */
export const effectOf = (key: string, guess: Assumption, ways: Way[], firstOnly = false): Effect =>
  firstOnly
    ? { key, guess, tried: ways, matters: false, firstOnly }
    : { key, guess, tried: ways, matters: ways.some(w => changes(w.tried)) };

/** The effects in the order of how far each moves the result, those tried on the first runs only after the rest and those
 *  not tried last, and each group in the order the guesses were in. */
export function ranked(effects: readonly Effect[]): Effect[] {
  const at = new Map(effects.map((e, i) => [e, i]));
  return effects.toSorted((a, b) => {
    const [x, y] = [mostMoved(a), mostMoved(b)];
    const first = Number(a.firstOnly === true) - Number(b.firstOnly === true);
    if (x && y) return first || further(x.tried, y.tried) || (at.get(a) ?? 0) - (at.get(b) ?? 0);
    return Number(x === undefined) - Number(y === undefined) || (at.get(a) ?? 0) - (at.get(b) ?? 0);
  });
}

/** How many of the guesses that move the result most are tried together. */
const TOGETHER = 3;

/** The ways to set the biggest guesses of `effects`, in order, to try together: for `slower` each the way that added most to
 *  the middle pair's time (or saved least), for `quicker` the way that saved most. A guess tried one way only is set that way
 *  for the side it went, and of the choices at one step only the biggest. None when fewer than two would be set. */
export function jointWays(effects: readonly Effect[], side: Joint['side']): Joint['ways'] {
  const sign = side === 'slower' ? -1 : 1;
  // the choices at one step are one guess seen from each side, so only the biggest of them is set
  const steps = new Set<string>();
  const ways = effects
    .filter(e => {
      if (e.tried.length === 0) return false;
      if (e.guess.kind !== 'choice') return true;
      const again = steps.has(e.guess.id);
      steps.add(e.guess.id);
      return !again;
    })
    .slice(0, TOGETHER)
    .flatMap(e => {
      // on a tie the slower side takes the higher number and the quicker the lower, as more of a time or a count is slower
      const order = (w: Way) =>
        sign * shiftOf(w.tried) + (w.dir === (side === 'slower' ? 'higher' : 'lower') ? 1e-9 : 0);
      const best = e.tried.toSorted((a, b) => order(b) - order(a))[0];
      const fits = best && (e.tried.length > 1 || sign * shiftOf(best.tried) >= 0);
      return best && fits ? [{ key: e.key, guess: e.guess, dir: best.dir, value: best.value }] : [];
    });
  return ways.length > 1 ? ways : [];
}
