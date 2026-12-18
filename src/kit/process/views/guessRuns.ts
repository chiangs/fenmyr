import { busiestWeeks, guessesOf, type Side, type Tryable } from '../engine/guesses.ts';
import { type SimResult, simulate } from '../engine/simulate.ts';
import { type Dir, effectOf, type Guessed, type Look, lookOf, ranked } from './guessMoves.ts';
import { type Done, doneOf } from './simDone.ts';
import { defaultEnd } from './simFigures.ts';

// What there is to run to see which guesses a result depends on, and what the runs say. Each way of trying a guess is a job of
// a few runs: the first runs of the same luck the result was made from, so that what differs is the guess and nothing else. The
// page makes them a few at a time (useGuesses.ts), and a test or a script makes them all at once. Pure.

/** How many runs each way of trying a guess is given. */
export const TRIAL_RUNS = 20;

/** One way of trying a guess: the guess (its place among them), which way and the flow with it set so. */
export type Job = { at: number; dir: Dir; side: Side };

export type Plan = { end: string | null; base: Look; tryable: Tryable[]; jobs: Job[] };

/** What to run for the result `done`, and what the flow as it is gives on the same runs; none when it has no guess. */
export function planOf(done: Done): Plan | undefined {
  const first = done.results.slice(0, TRIAL_RUNS);
  const base = doneOf(done.flow, first);
  const tryable = guessesOf(done.flow, busiestWeeks(done.flow, first));
  if (!base || tryable.length === 0) return undefined;
  const end = defaultEnd(done);
  const jobs = tryable.flatMap((t, at) =>
    (['lower', 'higher'] as const).flatMap((dir): Job[] => {
      const side = t[dir];
      return side ? [{ at, dir, side }] : [];
    }),
  );
  return { end, base: lookOf(base, end), tryable, jobs };
}

/** What a job's runs say: its look, none when there was nothing to look at. */
export function lookFor(plan: Plan, job: Job, results: SimResult[]): Look | undefined {
  const tried = doneOf(job.side.flow, results);
  return tried && lookOf(tried, plan.end);
}

/** The guesses of a plan in the order of how far they move the result, from what each job's runs said (`looks`, by the place
 *  of its guess and the way it was tried). */
export function guessedOf(plan: Plan, looks: readonly Partial<Record<Dir, Look>>[]): Guessed {
  const effects = plan.tryable.map((t, at) => effectOf(t, plan.base, looks[at] ?? {}));
  return { end: plan.end, base: plan.base, effects: ranked(effects) };
}

/** All the runs at once, as a test or a script wants them, and the page makes a few at a time. */
export function guessAll(done: Done): Guessed | undefined {
  const plan = planOf(done);
  if (!plan) return undefined;
  const looks = plan.tryable.map((): Partial<Record<Dir, Look>> => ({}));
  for (const job of plan.jobs) {
    const results = Array.from({ length: TRIAL_RUNS }, (_, run) => simulate(job.side.flow, run));
    const look = lookFor(plan, job, results);
    const slot = looks[job.at];
    if (look && slot) slot[job.dir] = look;
  }
  return guessedOf(plan, looks);
}
