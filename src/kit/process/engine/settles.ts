import type { Flow, Hours, Volume } from './flow.ts';
import { madeCases } from './madeCases.ts';
import { type SimResult, simulateCases } from './simulate.ts';

// How many cases a flow holds in progress once it has run long from empty, which a count people say is in progress is set
// beside. A run that starts from the said count carries it through, so it can't say whether the count is far off; and one
// of the weeks Simulate shows is still filling its queues, so on a role near its full load it reads short of what the
// process holds once it has run for years. This one starts empty, runs for up to two years or as many weeks as keep it
// under MOST_MADE cases, and leaves out the first half. A flow whose line keeps growing holds more every week it runs, so
// its last weeks are where the run was stopped and no count. One run of a flow that settles is too uneven to say (a quarter
// of one holds anywhere from a third to three times the one before it), so the quarters' averages are taken over all the
// runs, and the flow never settles when the last holds more than 1.2 times the third's and at least 10 more. Pure.

const WEEK = 168;
// how many of a run's last weeks the count is taken over
const LAST = 4;
const MOST_WEEKS = 104;
const MOST_MADE = 1900;

/** How many runs the count is the mean of. */
export const SETTLE_RUNS = 20;

// the last quarter of the runs holds more than this many times the third's, and at least PILING_APART more, when a flow never
// settles. The flows that settle measured 0.98 to 1.05 times and at most 1.5 more, but one a role keeps 91% busy is still
// filling and holds 1.24 times as many and only 2.8 more; those that grow measured 1.38 times and 26 more
const PILING = 1.2;
const PILING_APART = 10;

/** What one run from empty says: how many cases it holds in progress over its last weeks, and on average over the third and
 *  the last quarter of the run. */
export type Settle = { count: number; third: number; last: number };

/** Whether a flow whose runs hold `third` cases in progress on average in the third quarter and `last` in the last never
 *  settles: it holds more than 1.2 times as many, and at least 10 more. */
export const pilesUp = (third: number, last: number): boolean => last > third * PILING && last - third >= PILING_APART;

const mean = (xs: readonly number[]): number => xs.reduce((sum, x) => sum + x, 0) / xs.length;

/** How many cases a flow holds in progress once it has run long, from the runs made of it: the mean of their counts, or
 *  `never` when its quarters, averaged over the runs, say it piles up. */
export function settledAt(runs: readonly Settle[]): number | 'never' {
  return pilesUp(mean(runs.map(r => r.third)), mean(runs.map(r => r.last))) ? 'never' : mean(runs.map(r => r.count));
}

// how many weeks a run to settle lasts: 104, or as many as keep it under 1,900 cases, and never fewer than the flow's own
const settleWeeks = (volume: Pick<Volume, 'perWeek' | 'weeks'>): number =>
  Math.max(volume.weeks, Math.min(MOST_WEEKS, Math.floor(MOST_MADE / volume.perWeek)));

// the cases of a run in progress over hours `from` to `to`, on average: those it started with as well as those that came in
function heldIn(r: SimResult, from: Hours, to: Hours): number {
  let hours = 0;
  for (const k of [...(r.leftOut ?? []), ...r.cases]) {
    const end = k.hours === undefined ? Number.POSITIVE_INFINITY : k.start + k.hours;
    hours += Math.max(0, Math.min(end, to) - Math.max(k.start, from));
  }
  return hours / (to - from);
}

/** How many cases run number `run` of `flow` has in progress over its last 4 weeks, when it starts with none, as long as
 *  it takes to settle and with the first half left out of it, and on average over the third and the last quarter of it. The
 *  count `flow` says are in progress is not used. */
export function settleRun(flow: Flow, run: number): Settle {
  const { volume } = flow;
  if (!volume) return { count: 0, third: 0, last: 0 };
  const { inProgress: _, ...rest } = volume;
  const weeks = settleWeeks(volume);
  const long: Flow = { ...flow, volume: { ...rest, weeks } };
  const r = simulateCases(long, madeCases(long, run), weeks, undefined, Math.floor(weeks / 2));
  const quarter = (weeks * WEEK) / 4;
  return {
    count: heldIn(r, (weeks - Math.min(LAST, weeks)) * WEEK, weeks * WEEK),
    third: heldIn(r, 2 * quarter, 3 * quarter),
    last: heldIn(r, 3 * quarter, 4 * quarter),
  };
}
