import { warmWeeks } from '../engine/arrivals.ts';
import type { Flow } from '../engine/flow.ts';
import { type Over, overRuns, type Spread } from '../engine/overRuns.ts';
import { type SimResult, simulate } from '../engine/simulate.ts';

// What Simulate has worked out for one flow: the results of its runs and what they say together, which every figure on the
// page is read from. Pure, so Node can make the same thing the page shows.

/** How many runs of different luck Simulate makes. */
export const RUNS = 100;

export type Done = { flow: Flow; results: SimResult[]; over: Over };

/** What `results`, the runs made of `flow`, say together; none when there are no runs. */
export function doneOf(flow: Flow, results: SimResult[]): Done | undefined {
  const over = overRuns(results, flow.target?.hours);
  return over && { flow, results, over };
}

/** All the runs of `flow` at once, as a test or a script wants them, and the page does a few at a time. */
export const doneAll = (flow: Flow): Done | undefined =>
  doneOf(
    flow,
    Array.from({ length: RUNS }, (_, run) => simulate(flow, run)),
  );

/** What one case of a flow and its volume are called: "idea" and "ideas", and "case" and "cases" when the board didn't say. */
export const namesOf = (flow: Flow): { one: string; many: string } => ({
  one: flow.volume?.one ?? 'case',
  many: flow.volume?.many ?? 'cases',
});

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const rangeOf = ({ low, middle, high }: Spread): string => (low === high ? String(middle) : `${low} to ${high}`);

/** How many cases the runs made up over their weeks, which varies from run to run: `range` is the range 8 in 10 runs fall in
 *  ("141 to 170"), or one number when that is all, `counted` the same of the cases the figures are of, without those left out while the queues
 *  fill, and `of` the count a figure of the middle run is out of ("about 116", or "116"). `plural` is whether to call them
 *  by the word for several. */
export function madeOf({ flow, over }: Done): { range: string; counted: string; of: string; plural: boolean } {
  // the cases in progress as a run begins were not made up over its weeks
  const going = flow.volume?.inProgress?.count ?? 0;
  const { counted } = over;
  const made = { low: over.made.low - going, middle: over.made.middle - going, high: over.made.high - going };
  return {
    range: rangeOf(made),
    counted: rangeOf(counted),
    of: counted.low === counted.high ? String(counted.middle) : `about ${counted.middle}`,
    plural: made.low !== made.high || made.middle !== 1,
  };
}

/** What the figures leave out of each run, said after the count of cases: "; the first 6 weeks are left out while the queues
 *  fill, so the figures are of the 105 to 133 ideas after", or of those already in progress as a run begins; nothing when it
 *  leaves out nothing. */
export function leftOutWords(done: Done): string {
  const { volume } = done.flow;
  if (!volume) return '';
  const { one, many } = namesOf(done.flow);
  const going = volume.inProgress?.count;
  if (going !== undefined) return `, each starting with ${going} already in progress, which the figures leave out`;
  const warm = warmWeeks(volume);
  if (warm === 0) return '';
  const first = warm === 1 ? 'the first week is' : `the first ${warm} weeks are`;
  const { counted } = done.over;
  const name = counted.low === counted.high && counted.middle === 1 ? one : many;
  return `; ${first} left out while the queues fill, so the figures are of the ${madeOf(done).counted} ${name} after`;
}
