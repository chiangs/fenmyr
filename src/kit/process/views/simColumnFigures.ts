import { type Done, namesOf } from './simDone.ts';
import { type Dots, dotsOf } from './simDots.ts';
import { middleOf, reachLine, timesFor } from './simFigures.ts';
import { percentText, rangeText, timeText, unitFor } from './simTime.ts';

// What a column says of its runs, for the end the figures are for: how long a typical case takes, the range 8 in 10 runs fall
// in first, as the cards with nothing tried say it, every case one by one as dots and the middle run's under them; how long
// the slowest tenth take, the share that meet the target, and how many reach that end, with how many more or fewer than the process as it is now (a change that
// sends fewer cases away lets more get through, which the times alone would hide). Pure, so Node can read it.

export type ColumnFigures = {
  // the times in the unit the typical one reads best in: the range a typical case's time falls in, every case one by one,
  // the middle run's under them (empty when the range is that one figure) and the slowest tenth's; none when no case reaches the end
  times?: { range: string; dots?: Dots; middle: string; slow: string };
  // the target and the share within it; none with no target
  target?: { label: string; value: string };
  reach: string;
};

/** The figures of `done` for cases that reach `end` (every case that reaches one when it is none), set beside `now`, the
 *  process as it is now, unless it is that. */
export function columnFigures(done: Done, end: string | null, now?: Done): ColumnFigures {
  const times = timesFor(done, end);
  const { typical, slowTenth, within, count } = times;
  const aim = done.flow.target?.hours;
  const unit = typical ? unitFor(typical.middle) : undefined;
  const more = now === undefined ? 0 : count.middle - timesFor(now, end).count.middle;
  const against =
    now === undefined
      ? ''
      : more === 0
        ? ', the same number as now'
        : `, ${Math.abs(more)} ${more > 0 ? 'more' : 'fewer'} than now`;
  const range = typical && unit ? rangeText(typical.low, typical.high, unit) : '';
  const dots = unit === undefined ? undefined : dotsOf(times, unit, done.over.runs, namesOf(done.flow), aim);
  return {
    ...(typical && slowTenth && unit
      ? {
          times: {
            range,
            ...(dots ? { dots } : {}),
            middle: middleOf(range, timeText(typical.middle, unit)),
            slow: timeText(slowTenth.middle, unit),
          },
        }
      : {}),
    ...(aim !== undefined && within
      ? { target: { label: `Meet the target of ${timeText(aim)}`, value: percentText(within.middle) } }
      : {}),
    reach: `${reachLine(done, end)}${against}`,
  };
}
