import { SETTLE_RUNS, settleRun } from '../../src/kit/process/engine/settles.ts';
import { planOf } from '../../src/kit/process/views/guessRuns.ts';
import type { Done } from '../../src/kit/process/views/simDone.ts';

/** How many cases the flow of `done` settles at in progress, as the guess panel's work finds it, with all its runs made at
 *  once; none when no card or request says how many are in progress. */
export function settlesOf(done: Done): number | undefined {
  const flow = planOf(done)?.settle;
  if (!flow) return undefined;
  let sum = 0;
  for (let run = 0; run < SETTLE_RUNS; run++) sum += settleRun(flow, run);
  return sum / SETTLE_RUNS;
}
