import type { Flow } from '../engine/flow.ts';
import { type Over, overRuns } from '../engine/overRuns.ts';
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
