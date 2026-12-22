import type { Flow } from '../engine/flow.ts';
import { actualText } from '../engine/howLong.ts';
import type { Spread } from '../engine/overRuns.ts';
import { namesOf } from './simDone.ts';

// What Simulate sets beside its figures from what people say of the process: how long a case usually takes today (the flow's
// `actual`). It is a check of the model, so its words say what the model may be missing, never what the process does. A gap is
// said only when the model's typical range is wholly more than FAR times quicker or slower than what people said: people
// round what they say, a typical case can be meant as the middle one or the mean, and 26 weeks of a role near its full load
// read short of a process that has run for years, which together put a right figure up to 1.47 times off on the boards
// measured. Pure, so Node can read it.

/** The line that gives what people said, and when the model is far from it, the line that says how far and what that may
 *  mean. */
export type Said = { line: string; gap?: string };

// how many times one figure must be the other before Simulate says the model may be off: half as much again
const FAR = 1.5;

// a ratio to one place of decimals, rounded down, so that "at least" stays true
const atLeast = (r: number): string => String(Math.floor(r * 10) / 10);

/** What people say a case usually takes, beside `typical`, the range 8 in 10 runs' typical time falls in, with how far apart
 *  when that range is wholly more than FAR times quicker or slower. None when nobody said. */
export function actualSaid(flow: Flow, typical: Spread): Said | undefined {
  const { actual } = flow;
  if (!actual) return undefined;
  const { one, many } = namesOf(flow);
  const line = `People say it usually takes ${actualText(actual)}.`;
  if (actual.from > typical.high * FAR)
    return {
      line,
      gap: `That is at least ${atLeast(actual.from / typical.high)} times as long as this model’s typical ${one}, so the model may be missing waits or steps.`,
    };
  if (typical.low > actual.to * FAR)
    return {
      line,
      gap: `This model’s typical ${one} takes at least ${atLeast(typical.low / actual.to)} times as long, so the model may hold ${many} up longer than the process does.`,
    };
  return { line };
}
