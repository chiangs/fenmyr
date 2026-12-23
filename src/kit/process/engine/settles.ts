import type { Flow, Hours, Volume } from './flow.ts';
import { madeCases } from './madeCases.ts';
import { type SimResult, simulateCases } from './simulate.ts';

// How many cases a flow holds in progress once it has run long from empty, which a count people say is in progress is set
// beside. A run that starts from the said count carries it through, so it can't say whether the count is far off; and one
// of the weeks Simulate shows is still filling its queues, so on a role near its full load it reads short of what the
// process holds once it has run for years. This one starts empty, runs for up to two years or as many weeks as keep it
// under MOST_MADE cases, and leaves out the first half. Pure.

const WEEK = 168;
// how many of a run's last weeks the count is taken over
const LAST = 4;
const MOST_WEEKS = 104;
const MOST_MADE = 1900;

/** How many runs the count is the mean of. */
export const SETTLE_RUNS = 20;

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
 *  it takes to settle and with the first half left out of it. The count `flow` says are in progress is not used. */
export function settleRun(flow: Flow, run: number): number {
  const { volume } = flow;
  if (!volume) return 0;
  const { inProgress: _, ...rest } = volume;
  const weeks = settleWeeks(volume);
  const long: Flow = { ...flow, volume: { ...rest, weeks } };
  const r = simulateCases(long, madeCases(long, run), weeks, undefined, Math.floor(weeks / 2));
  return heldIn(r, (weeks - Math.min(LAST, weeks)) * WEEK, weeks * WEEK);
}
