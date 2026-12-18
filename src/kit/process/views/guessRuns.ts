import type { Flow } from '../engine/flow.ts';
import { busiestWeeks, guessesOf, type Side, type Tryable, withGuess } from '../engine/guesses.ts';
import { type SimResult, simulate } from '../engine/simulate.ts';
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
import { queueOf } from './headQueue.ts';
import { type Done, doneOf, RUNS } from './simDone.ts';
import { defaultEnd } from './simFigures.ts';

// What there is to run to see which guesses a result depends on, and what the runs say. Each way of trying a guess is a job of
// the result's runs, made again on the same run numbers with the guess set so, so that what differs in
// each pair of runs is the guess and nothing else. Once every guess is tried, the TOGETHER biggest are tried together, each
// set the way that slowed a typical case most and then the way that sped it most, two jobs more. The page makes the jobs a
// few runs at a time (useGuesses.ts), and a test or a script makes them all at once. Pure.

/** How many runs each way of trying a guess is given: as many as the result has, on the same run numbers, so each guess is
 *  judged on the very runs the headline is. */
const TRIAL_RUNS = RUNS;

/** How many of the runs the busiest week of someone with no limit is read from, which the limit they are tried with is: the
 *  busiest week of all of them is one so rare that a limit of it would hardly ever be met. */
const BUSIEST_RUNS = 20;

/** One way of trying a guess: the guess (its place among them), which way and the flow with it set so. */
type Job = { at: number; dir: Dir; side: Side };

/** `first` is the run number of the result's first run, which run i of each job is made on with it. */
export type Plan = { base: Base; tryable: Tryable[]; jobs: Job[]; busiest: Map<string, number>; first: number };

/** What to run for the result `done`, whose runs are numbered from `first`, with each job `count` runs; none when it has no
 *  guess. */
export function planOf(done: Done, first = 0, count = TRIAL_RUNS): Plan | undefined {
  const runs = doneOf(done.flow, done.results.slice(0, count));
  const busiest = busiestWeeks(done.flow, done.results.slice(0, BUSIEST_RUNS));
  const tryable = guessesOf(done.flow, busiest);
  if (!runs || tryable.length === 0) return undefined;
  const base: Base = { end: defaultEnd(done), headline: queueOf(done.flow, done.over), runs };
  const jobs = tryable.flatMap((t, at) =>
    (['lower', 'higher'] as const).flatMap((dir): Job[] => {
      const side = t[dir];
      return side ? [{ at, dir, side }] : [];
    }),
  );
  return { base, tryable, jobs, busiest, first };
}

/** How many runs a job of `plan` is made of, and the run number of the nth. */
export const runsOf = (plan: Plan): number => plan.base.runs.results.length;
export const runNumber = (plan: Plan, n: number): number => plan.first + n;

/** What a job's runs of `flow` did; none when there was nothing to look at. */
function triedFor(plan: Plan, flow: Flow, results: SimResult[]): Tried | undefined {
  const trial = doneOf(flow, results);
  return trial && triedOf(plan.base, trial);
}

/** The guesses of a plan in the order of how far they move the result, from what each job's runs did (`tried`, by the place
 *  of its guess and the way it was tried). */
export function effectsOf(plan: Plan, tried: readonly Partial<Record<Dir, Tried>>[]) {
  return ranked(
    plan.tryable.map((t, at) =>
      effectOf(
        t.key,
        t.guess,
        (['lower', 'higher'] as const).flatMap((dir): Way[] => {
          const [side, got] = [t[dir], tried[at]?.[dir]];
          return side && got ? [{ dir, value: side.value, tried: got }] : [];
        }),
      ),
    ),
  );
}

/** The two jobs that try the biggest guesses together, the flow with each set its way, once each guess is tried alone. */
export type JointJob = { side: Joint['side']; ways: Joint['ways']; flow: Flow };

export function jointJobs(plan: Plan, effects: Guessed['effects']): JointJob[] {
  return (['slower', 'quicker'] as const).flatMap(side => {
    const ways = jointWays(effects, side);
    let flow: Flow | undefined = plan.base.runs.flow;
    for (const w of ways) flow = flow && withGuess(flow, w.guess, w.dir, plan.busiest)?.flow;
    return flow && ways.length > 0 ? [{ side, ways, flow }] : [];
  });
}

/** All that was found: the effects, and what each joint job did. */
export function guessedOf(
  plan: Plan,
  effects: Guessed['effects'],
  joints: { job: JointJob; tried?: Tried }[],
): Guessed {
  const together = joints.flatMap(({ job, tried }): Joint[] =>
    tried ? [{ side: job.side, ways: job.ways, tried, matters: changes(tried) }] : [],
  );
  return { end: plan.base.end, headline: plan.base.headline, effects, together };
}

const runAll = (plan: Plan, flow: Flow): SimResult[] =>
  Array.from({ length: runsOf(plan) }, (_, n) => simulate(flow, runNumber(plan, n)));

/** All the runs at once, as a test or a script wants them, and the page makes a few at a time. `first` is the run number of
 *  the result's first run, and `count` how many runs each job has. */
export function guessAll(done: Done, first = 0, count = TRIAL_RUNS): Guessed | undefined {
  const plan = planOf(done, first, count);
  if (!plan) return undefined;
  const tried = plan.tryable.map((): Partial<Record<Dir, Tried>> => ({}));
  for (const job of plan.jobs) {
    const got = triedFor(plan, job.side.flow, runAll(plan, job.side.flow));
    const slot = tried[job.at];
    if (got && slot) slot[job.dir] = got;
  }
  const effects = effectsOf(plan, tried);
  const joints = jointJobs(plan, effects).map(job => {
    const got = triedFor(plan, job.flow, runAll(plan, job.flow));
    return got ? { job, tried: got } : { job };
  });
  return guessedOf(plan, effects, joints);
}
