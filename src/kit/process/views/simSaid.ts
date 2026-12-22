import type { Flow, Hours } from '../engine/flow.ts';
import { actualText } from '../engine/howLong.ts';
import type { Spread } from '../engine/overRuns.ts';
import type { SimResult } from '../engine/simulate.ts';
import { isSaid } from '../engine/volume.ts';
import { type Done, namesOf } from './simDone.ts';
import { CLOCK, quantity } from './simTime.ts';

// What Simulate sets beside its figures from the two real figures people give it: how long a case usually takes today (the
// flow's `actual`) and how many are in progress (the volume's `inProgress`). Each is a check of the model, so its words say
// what the model may be missing, never what the process does. A gap is said only when one figure is more than FAR times the
// other: people round what they say, a typical case can be meant as the middle one or the mean, and 26 weeks of a role near
// its full load read short of a process that has run for years, which together put a right figure up to 1.47 times off on
// the boards measured. For the typical time the model's whole range must be that far off, and for the count, which is a
// single figure, the two must also be 2 apart, since a flow of a case or two in progress reads that far by luck. Pure, so
// Node can read it.

/** The line that gives what people said, and when the model is far from it, the line that says how far and what that may
 *  mean. */
export type Said = { line: string; gap?: string };

// how many times one figure must be the other before Simulate says the model may be off: half as much again
const FAR = 1.5;
// how many of a run's last weeks the model's count in progress is taken over, and how many cases apart the two counts must
// be as well, so that a right count of one or two is never far
const LAST = 4;
const APART = 2;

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

// the cases of a run in progress over hours `from` to `to`, on average: those it started with as well as those that came in
function heldIn(r: SimResult, from: Hours, to: Hours): number {
  let hours = 0;
  for (const k of [...(r.leftOut ?? []), ...r.cases]) {
    const end = k.hours === undefined ? Number.POSITIVE_INFINITY : k.start + k.hours;
    hours += Math.max(0, Math.min(end, to) - Math.max(k.start, from));
  }
  return hours / (to - from);
}

/** How many people say are in progress beside how many the runs have in progress over their last 4 weeks (all of them when
 *  they have 4 or fewer), starting from those, on average; with which way they differ when one is more than FAR times the
 *  other and they are at least 2 apart. None when no card or request said how many are in progress. */
export function countSaid(done: Done): Said | undefined {
  const { flow, results } = done;
  const volume = flow.volume;
  const going = volume?.inProgress;
  if (!volume || !going || !isSaid(going) || results.length === 0) return undefined;
  const last = Math.min(LAST, volume.weeks);
  const [from, to] = [(volume.weeks - last) * CLOCK.weeks, volume.weeks * CLOCK.weeks];
  const held = results.reduce((sum, r) => sum + heldIn(r, from, to), 0) / results.length;
  const { one, many } = namesOf(flow);
  const said = going.count;
  const over = last === volume.weeks ? `its ${quantity(last, 'weeks')}` : `its last ${quantity(last, 'weeks')}`;
  const line = `People say about ${said} ${said === 1 ? `${one} is` : `${many} are`} in progress. Starting from them, this model has about ${Math.round(held)} in progress over ${over}.`;
  if (said > held * FAR && said - held >= APART)
    return {
      line,
      gap: `That is far fewer, so the model may get through ${many} faster than the process does or bring fewer in, or the process has fallen behind.`,
    };
  if (held > said * FAR && held - said >= APART)
    return {
      line,
      gap: `That is far more, so the model may take longer over ${many} than the process does or bring more in.`,
    };
  return { line };
}
