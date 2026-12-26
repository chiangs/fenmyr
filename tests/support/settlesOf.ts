import { SETTLE_RUNS, type Settle, settledAt, settleRun } from '../../src/kit/process/engine/settles.ts';
import { planOf } from '../../src/kit/process/views/guessRuns.ts';
import type { Done } from '../../src/kit/process/views/simDone.ts';

/** How many cases the flow of `done` settles at in progress, or that it never does, as the guess panel's work finds it, with
 *  all its runs made at once; none when no card or request says how many are in progress. */
export function settlesOf(done: Done): number | 'never' | undefined {
  const flow = planOf(done)?.settle;
  if (!flow) return undefined;
  const runs: Settle[] = [];
  for (let run = 0; run < SETTLE_RUNS; run++) runs.push(settleRun(flow, run));
  return settledAt(runs);
}
