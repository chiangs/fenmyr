import { MAX_VISITS } from '../engine/run.ts';
import { stepName } from '../engine/words.ts';
import { type Done, madeOf, namesOf } from './simDone.ts';
import { percentText } from './simTime.ts';

// What Simulate says of the cases cut off for reaching one step too often, which no figure of time can hold: how many, and
// above a share of them a warning that the figures leave them out and the step most were cut off at. Nothing when no case
// in any run was cut off, so a process that never loops that far reads as it always did. Pure, so Node can read it.

/** The share of all cases above which a warning goes with the count. */
const CUT_WARNING = 0.01;

// to a tenth of a percent below 10%, so a share just over the line never reads as 1%
const shareText = (share: number): string => (share < 0.1 ? `${Math.round(share * 1000) / 10}%` : percentText(share));

export type CutSay = { count: string; warning?: string };

/** The line that counts the cases cut off: the range 8 in 10 runs fall in, then the middle run's count, and the warning when
 *  more than `CUT_WARNING` of every case made were. None when no run cut a case off. */
export function cutSay(done: Done): CutSay | undefined {
  const { flow, results, over } = done;
  const { count, runs, share, step } = over.cut;
  if (runs === 0) return undefined;
  const { many } = namesOf(flow);
  const made = madeOf(done).of;
  const why = `cut off for reaching one step more than ${MAX_VISITS} times`;
  const said =
    count.high === 0
      ? `Some ${many} were ${why}, in ${runs} of ${results.length} runs of this model.`
      : count.low === count.high
        ? `${count.middle} of ${made} ${many} ${count.middle === 1 ? 'was' : 'were'} ${why}.`
        : `${count.low} to ${count.high} of ${made} ${many} were ${why}, ${count.middle} in the middle run.`;
  if (share <= CUT_WARNING || step === undefined) return { count: said };
  return {
    count: said,
    warning: `The figures leave out the ${shareText(share)} of ${many} that were cut off, most of them at ${stepName(flow, step)}. The process may loop more than the cards say, so ${many} may take longer than these figures show.`,
  };
}
