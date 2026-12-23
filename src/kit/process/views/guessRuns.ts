import type { Flow } from '../engine/flow.ts';
import { guessesOf, type Side, type Tryable, withGuess } from '../engine/guesses.ts';
import { SETTLE_RUNS, type Settle, settledAt, settleRun } from '../engine/settles.ts';
import { type SimResult, simulate } from '../engine/simulate.ts';
import { isSaid } from '../engine/volume.ts';
import { MOST_GUESSES } from './guessFacts.ts';
import {
  type Base,
  changes,
  type Dir,
  effectOf,
  type Guessed,
  type Joint,
  jointWays,
  ranked,
  type Tried,
  triedOf,
  type Way,
} from './guessMoves.ts';
import { couldChange, type Marks, marksOf, type Seen, seenOf, triedSoFar } from './guessStop.ts';
import { queueOf } from './headQueue.ts';
import { type Done, doneOf, RUNS } from './simDone.ts';
import { defaultEnd } from './simFigures.ts';

// What there is to run to see which guesses a result depends on, and what the runs say. Each way of trying a guess is a job of
// the result's runs, made again on the same run numbers with the guess set so, so that what differs in each pair of runs is
// the guess and nothing else. A job stops early once the runs still to come could not make it change the result
// (guessStop.ts), so only one that could, or nearly could, is made on all of them. A flow with more guesses than go on the
// board first makes a few runs of each, and only those that move the result most then go on. Once every guess is tried, the
// TOGETHER biggest are tried together, each set the way that slowed a typical case most and then the way that sped it most,
// two jobs more. A flow whose count in progress is said first makes SETTLE_RUNS runs from empty for the count it is set beside
// (settles.ts), and does so with no guess to try too. It is all one piece of work that pauses after each run (tryAll), which
// the page goes on with a few runs at a time (useGuesses.ts) and a test or a script makes at once. Pure.

/** How many runs each way of trying a guess is given: as many as the result has, on the same run numbers, so each guess is
 *  judged on the very runs the headline is. */
const TRIAL_RUNS = RUNS;

/** One way of trying a guess: the guess (its place among them), which way and the flow with it set so. */
type Job = { at: number; dir: Dir; side: Side };

/** `first` is the run number of the result's first run, which run i of each job is made on with it, and `seen` what its runs
 *  say that a job is judged against as it goes (guessStop.ts). `settle` is the flow whose count in progress is said, which
 *  how many it settles at is worked out for (settles.ts). */
export type Plan = {
  base: Base;
  seen: Seen;
  tryable: Tryable[];
  jobs: Job[];
  first: number;
  settle?: Flow;
};

/** What to run for the result `done`, whose runs are numbered from `first`, with each job `count` runs; none when it has no
 *  guess and its count in progress is not said. */
export function planOf(done: Done, first = 0, count = TRIAL_RUNS): Plan | undefined {
  const runs = doneOf(done.flow, done.results.slice(0, count));
  const tryable = guessesOf(done.flow);
  const going = done.flow.volume?.inProgress;
  const settle = going && isSaid(going) ? done.flow : undefined;
  if (!runs || (tryable.length === 0 && !settle)) return undefined;
  const base: Base = { end: defaultEnd(done), headline: queueOf(done.flow, done.over), runs };
  const jobs = tryable.flatMap((t, at) =>
    (['lower', 'higher'] as const).flatMap((dir): Job[] => {
      const side = t[dir];
      return side ? [{ at, dir, side }] : [];
    }),
  );
  return { base, seen: seenOf(base), tryable, jobs, first, ...(settle ? { settle } : {}) };
}

/** How many runs a job of `plan` is made of at most. */
const runsOf = (plan: Plan): number => plan.base.runs.results.length;

/** How many runs each job of a flow with more than MOST_GUESSES guesses is made of first, which they are put in order by. */
const FIRST_RUNS = 20;

/** A job as its runs are made: the flow it runs, the runs so far with what each says, and whether it is finished. */
type Trying = { flow: Flow; results: SimResult[]; marks: Marks[]; done: boolean };

const trying = (flow: Flow): Trying => ({ flow, results: [], marks: [], done: false });

// makes the next run of a job, which is finished once all its runs are made or none to come could change what it does; asking
// that takes a hundredth of the time a run does
function runNext(plan: Plan, t: Trying) {
  const r = simulate(t.flow, plan.first + t.results.length);
  t.results.push(r);
  t.marks.push(marksOf(r, plan.base.end));
  t.done = !couldChange(plan.seen, t.marks, runsOf(plan));
}

/** The guesses of a plan in the order of how far they move the result, from what each job's runs did (`tried`, by the place
 *  of its guess and the way it was tried), those not in `kept` tried on the first runs only. */
function effectsOf(plan: Plan, tried: readonly Partial<Record<Dir, Tried>>[], kept?: ReadonlySet<number>) {
  return ranked(
    plan.tryable.map((t, at) =>
      effectOf(
        t.key,
        t.guess,
        (['lower', 'higher'] as const).flatMap((dir): Way[] => {
          const [side, got] = [t[dir], tried[at]?.[dir]];
          return side && got ? [{ dir, value: side.value, tried: got }] : [];
        }),
        kept !== undefined && !kept.has(at),
      ),
    ),
  );
}

/** The flow with the biggest guesses set together, each its way, once each guess is tried alone. */
type JointJob = { side: Joint['side']; ways: Joint['ways']; flow: Flow };

function jointJobs(plan: Plan, effects: Guessed['effects']): JointJob[] {
  return (['slower', 'quicker'] as const).flatMap(side => {
    const ways = jointWays(effects, side);
    let flow: Flow | undefined = plan.base.runs.flow;
    for (const w of ways) flow = flow && withGuess(flow, w.guess, w.dir)?.flow;
    return flow && ways.length > 0 ? [{ side, ways, flow }] : [];
  });
}

/** What the work of trying the guesses pauses on: after a run, or for a turn of its own before and after a piece of work
 *  that takes longer than a run, such as saying 100 runs together. */
export type Pause = 'run' | 'turn';

// the runs of a job until it is finished, or has `upTo` runs
function* runs(plan: Plan, t: Trying, upTo = runsOf(plan)): Generator<Pause> {
  while (!t.done && t.results.length < upTo) {
    runNext(plan, t);
    yield 'run';
  }
}

// what a finished job did: what all its runs say together, each in a turn of its own, or for one stopped early the runs so far
function* triedBy(plan: Plan, t: Trying): Generator<Pause, Tried | undefined> {
  if (t.results.length < runsOf(plan)) return triedSoFar(plan.base, t.marks);
  yield 'turn';
  const trial = doneOf(t.flow, t.results);
  yield 'turn';
  const tried = trial && triedOf(plan.base, trial);
  yield 'turn';
  return tried;
}

// the places of the MOST_GUESSES guesses that move the result most in the first runs of each job, all when there are no more
function* keptOf(plan: Plan, tries: readonly Trying[]): Generator<Pause, Set<number> | undefined> {
  if (plan.tryable.length <= MOST_GUESSES || runsOf(plan) <= FIRST_RUNS) return undefined;
  for (const t of tries) yield* runs(plan, t, FIRST_RUNS);
  const first = doneOf(plan.base.runs.flow, plan.base.runs.results.slice(0, FIRST_RUNS));
  if (!first) return undefined;
  const base = { ...plan.base, runs: first };
  const tried = plan.tryable.map((): Partial<Record<Dir, Tried>> => ({}));
  for (const [i, job] of plan.jobs.entries()) {
    const t = tries[i];
    yield 'turn';
    const trial = t && doneOf(t.flow, t.results.slice(0, FIRST_RUNS));
    const slot = tried[job.at];
    if (trial && slot) slot[job.dir] = triedOf(base, trial);
  }
  yield 'turn';
  const at = new Map(plan.tryable.map((t, i) => [t.key, i]));
  return new Set(
    effectsOf(plan, tried)
      .slice(0, MOST_GUESSES)
      .map(e => at.get(e.key) ?? -1),
  );
}

// how many the flow settles at in progress, on average of the SETTLE_RUNS runs made from empty, a run at a time, or that it
// never does
function* settling(flow: Flow): Generator<Pause, number | 'never'> {
  const runs: Settle[] = [];
  for (let run = 0; run < SETTLE_RUNS; run++) {
    runs.push(settleRun(flow, run));
    yield 'run';
  }
  return settledAt(runs);
}

/** All the work of trying the guesses of `plan`, a piece at a time, pausing after each: how many a flow with a count said in
 *  progress settles at first, then each job until it is finished, then the biggest together, and what was found. A flow with
 *  more than MOST_GUESSES guesses first makes FIRST_RUNS runs of every job, and only the jobs of the guesses that move the
 *  result most in them go on. */
export function* tryAll(plan: Plan): Generator<Pause, Guessed> {
  const settled = plan.settle && (yield* settling(plan.settle));
  const tries = plan.jobs.map(job => trying(job.side.flow));
  const kept = yield* keptOf(plan, tries);
  const tried = plan.tryable.map((): Partial<Record<Dir, Tried>> => ({}));
  for (const [i, job] of plan.jobs.entries()) {
    const [t, slot] = [tries[i], tried[job.at]];
    if (!t || !slot) continue;
    if (kept === undefined || kept.has(job.at)) yield* runs(plan, t);
    const got = kept === undefined || kept.has(job.at) ? yield* triedBy(plan, t) : triedSoFar(plan.base, t.marks);
    if (got) slot[job.dir] = got;
  }
  const effects = effectsOf(plan, tried, kept);
  const together: Joint[] = [];
  for (const job of jointJobs(plan, effects)) {
    const t = trying(job.flow);
    yield* runs(plan, t);
    const got = yield* triedBy(plan, t);
    if (got) together.push({ side: job.side, ways: job.ways, tried: got, matters: changes(got) });
  }
  const { end, headline } = plan.base;
  const cap = kept && { kept: kept.size, firstRuns: FIRST_RUNS, allRuns: runsOf(plan) };
  return {
    end,
    headline,
    effects,
    together,
    ...(cap ? { cap } : {}),
    ...(settled === undefined ? {} : { settles: settled }),
  };
}

/** All the runs at once, as a test or a script wants them, and the page makes a few at a time. `first` is the run number of
 *  the result's first run, and `count` how many runs each job has. */
export function guessAll(done: Done, first = 0, count = TRIAL_RUNS): Guessed | undefined {
  const plan = planOf(done, first, count);
  if (!plan) return undefined;
  const work = tryAll(plan);
  for (;;) {
    const next = work.next();
    if (next.done) return next.value;
  }
}
