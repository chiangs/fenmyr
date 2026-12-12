import type { Hours } from '../engine/flow.ts';

// The axis a case's timeline is drawn on, as numbers so Node can test it: where the ticks and the weekends fall in the
// hours of the case. The clock starts on a Monday at 09:00 (flow.ts), so Saturday begins at hour 111 and Monday at 159.

const DAY = 24;
const WEEK = 7 * DAY;
const SATURDAY = 5 * DAY - 9;
const MONDAY = 7 * DAY - 9;

// A tick for each week, each day when the case is under two weeks long and each hour when it is under two days
const spacing = (total: Hours): Hours => (total < 2 * DAY ? 1 : total < 2 * WEEK ? DAY : WEEK);

// No more than this many ticks carry a label, so they fit a phone; the rest are marks only
const LABELLED = 6;
const EVERY = [1, 2, 3, 4, 6, 8, 12, 24, 52, 104, 260, 520];

type Tick = { at: Hours; label: string; labelled: boolean };
export type Scale = { total: Hours; ticks: Tick[]; weekends: { from: Hours; to: Hours }[] };

const labelOf = (at: Hours, apart: Hours): string => (apart === 1 ? `${at} h` : `Day ${at / DAY}`);

/** The longest time a target is drawn at, in days: ten years, which no case is as long as. */
export const LONGEST_DAYS = 3650;

/** Whether a target of `hours` can be drawn on the axis. */
export const drawable = (hours: Hours): boolean => hours <= LONGEST_DAYS * DAY;

/** The axis for a case of `hours`, which runs on to `reach` (the target) when that is later and can be drawn. */
export function scaleOf(hours: Hours, reach = 0): Scale {
  const total = Math.max(hours, drawable(reach) ? reach : 0, 1);
  const apart = spacing(total);
  const count = Math.floor(total / apart) + 1;
  const every = EVERY.find(n => n >= Math.ceil(count / LABELLED)) ?? count;
  const ticks = Array.from({ length: count }, (_, i) => ({
    at: i * apart,
    label: labelOf(i * apart, apart),
    labelled: i % every === 0,
  }));
  const weekends: Scale['weekends'] = [];
  for (let from = SATURDAY; from < total; from += WEEK)
    weekends.push({ from, to: Math.min(from + (MONDAY - SATURDAY), total) });
  return { total, ticks, weekends };
}

/** Where an hour falls along the axis, in percent. */
export const percent = (at: Hours, total: Hours): number => Math.round((at / total) * 1e4) / 100;
