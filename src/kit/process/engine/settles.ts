import type { Flow, Hours, Volume } from './flow.ts';
import { madeCases } from './madeCases.ts';
import { inMostRuns } from './overRuns.ts';
import { type SimResult, simulateCases } from './simulate.ts';

// How many cases a flow holds in progress once it has run long from empty, which a count people say is in progress is set
// beside. A run that starts from the said count carries it through, so it can't say whether the count is far off; and one
// of the weeks Simulate shows is still filling its queues, so on a role near its full load it reads short of what the
// process holds once it has run for years. This one starts empty, runs for up to two years or as many weeks as keep it
// under MOST_MADE cases, and leaves out the first half. A flow whose line keeps growing holds more every week it runs, so
// its last weeks are where the run was stopped and no count. That is said as the headline says it (overRuns.ts): more reach
// someone than they can take in at least 9 of 10 runs. The headline's own runs begin with the said count as a backlog, which
// reads as growth in a flow that settles; these begin empty, so the same measure is clean here. Pure.

const WEEK = 168;
// how many of a run's last weeks the count is taken over
const LAST = 4;
const MOST_WEEKS = 104;
const MOST_MADE = 1900;

/** How many runs the count is the mean of. */
export const SETTLE_RUNS = 20;

/** What one run from empty says: how many cases it holds in progress over its last weeks, and whether more reach someone than
 *  they can take in a week. */
export type Settle = { count: number; grows: boolean };

const mean = (xs: readonly number[]): number => xs.reduce((sum, x) => sum + x, 0) / xs.length;

/** How many cases a flow holds in progress once it has run long, from the runs made of it: the mean of their counts, or
 *  `never` when more reach someone than they can take in at least 9 of 10 of them, so that its line keeps growing. */
export function settledAt(runs: readonly Settle[]): number | 'never' {
  return inMostRuns(runs.filter(r => r.grows).length, runs.length) ? 'never' : mean(runs.map(r => r.count));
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
 *  it takes to settle and with the first half left out of it, and whether more reach someone than they can take in a week.
 *  The count `flow` says are in progress is not used. */
export function settleRun(flow: Flow, run: number): Settle {
  const { volume } = flow;
  if (!volume) return { count: 0, grows: false };
  const { inProgress: _, ...rest } = volume;
  const weeks = settleWeeks(volume);
  const long: Flow = { ...flow, volume: { ...rest, weeks } };
  const r = simulateCases(long, madeCases(long, run), weeks, undefined, Math.floor(weeks / 2));
  return {
    count: heldIn(r, (weeks - Math.min(LAST, weeks)) * WEEK, weeks * WEEK),
    grows: r.queues.some(q => q.reachedPerWeek > q.canTakePerWeek),
  };
}
