import type { Flow } from '../engine/flow.ts';
import { actualText } from '../engine/howLong.ts';
import type { Spread } from '../engine/overRuns.ts';
import type { Settled } from '../engine/settles.ts';
import { isSaid } from '../engine/volume.ts';
import { capital, type Done, namesOf } from './simDone.ts';
import { growing } from './simLines.ts';
import { quantity } from './simTime.ts';

// What Simulate sets beside its figures from the two real figures people give it: how long a case usually takes today (the
// flow's `actual`) and how many are in progress (the volume's `inProgress`). Each is a check of the model, so its words say
// what the model may be missing, never what the process does. A gap is said only when one figure is more than FAR times the
// other: people round what they say, a typical case can be meant as the middle one or the mean, and 26 weeks of a role near
// its full load read short of a process that has run for years, which together put a right figure up to 1.47 times off on
// the boards measured. For the typical time the model's whole range must be that far off, and for the count, which is a
// single figure, the two must also be 2 apart, since a flow of a case or two in progress reads that far by luck. The count is
// set beside what the flow settles at once it has run long from empty (settles.ts), not beside what runs that start from the
// said count hold, which carry a backlog through and so never read it. A flow whose line keeps growing never settles, so it
// says that and sets nothing beside the count, and nor does one at the edge of keeping up. The line stands under the headline,
// so where the two differ on whether cases pile up it says that they do. Pure, so Node can read it.

/** The line that gives what people said, and when the model is far from it, the line that says how far and what that may
 *  mean. */
export type Said = { line: string; gap?: string };

// how many times one figure must be the other before Simulate says the model may be off: half as much again
const FAR = 1.5;
// how many cases apart the two counts must be as well, so that a right count of one or two is never far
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

/** How many people say are in progress. Once the guess panel's work has found `settled`, what the flow holds in progress after
 *  running long from empty, it is set beside that, with which way they differ when one is more than FAR times the other and they
 *  are at least 2 apart. A flow at the edge of keeping up says so, and so does one that never settles, with no gap. Where the
 *  long runs and the headline's differ on whether cases pile up, it says so of both, so that the two lines agree. None when no
 *  card or request said how many are in progress. */
export function countSaid(done: Done, settled?: Settled): Said | undefined {
  const { flow, results, over } = done;
  const going = flow.volume?.inProgress;
  if (!going || !isSaid(going) || results.length === 0) return undefined;
  const { one, many } = namesOf(flow);
  const said = going.count;
  const told = `People say about ${said} ${said === 1 ? `${one} is` : `${many} are`} in progress.`;
  if (settled === undefined) return { line: told };
  const weeks = quantity(flow.volume?.weeks ?? 0, 'weeks');
  const grows = growing(flow, over).length > 0;
  // cases can pile up in the weeks the headline is of, such as busy ones, and not over the long runs, which are mostly past them
  const differs = grows && settled.kind !== 'never';
  const start = differs ? `${capital(many)} pile up in the ${weeks} above, but started` : 'Started';
  const left = `${told} ${start} empty and left to run,`;
  switch (settled.kind) {
    case 'settles':
      return beside(`${left} this model settles at about ${Math.round(settled.count)}.`, said, settled.count, many);
    case 'edge':
      return {
        line: `${left} this model is at the edge of keeping up: ${many} kept piling up in ${settled.grew} of its ${settled.of} long runs, so it has no steady count to set beside that.`,
      };
    case 'never':
      return {
        line: grows
          ? `${left} this model never settles, as ${many} keep piling up, so it has no count to set beside that.`
          : `${left} this model doesn’t keep up: ${many} pile up over its long runs, though the result above doesn’t show it, so it has no steady count to set beside that.`,
      };
    default: {
      const unhandled: never = settled;
      return unhandled;
    }
  }
}

// the count `said` beside the one the model settles at, which `line` gives, with which way they differ when that is far
function beside(line: string, said: number, settles: number, many: string): Said {
  if (said > settles * FAR && said - settles >= APART)
    return {
      line,
      gap: `That is far fewer, so the model may get through ${many} faster than the process does or bring fewer in, or the process has fallen behind.`,
    };
  if (settles > said * FAR && settles - said >= APART)
    return {
      line,
      gap: `That is far more, so the model may take longer over ${many} than the process does or bring more in.`,
    };
  return { line };
}
