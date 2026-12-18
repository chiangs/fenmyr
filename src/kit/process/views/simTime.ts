import type { Hours } from '../engine/flow.ts';

// How Simulate tells a length of time: hours, days or weeks, and one unit for a figure and for the range beside it, so a
// range never changes unit half way. The unit is the one a figure reads best in: whole hours up to two days, days up to two
// weeks and weeks after that, so the middle figure is never under 2 of its unit. Pure, so Node can read it.

export type Unit = 'hours' | 'days' | 'weeks';

const HOURS_IN: Record<Unit, Hours> = { hours: 1, days: 24, weeks: 168 };

/** The unit a time of `hours` is told in. */
export const unitFor = (hours: Hours): Unit =>
  hours < 2 * HOURS_IN.days ? 'hours' : hours < 2 * HOURS_IN.weeks ? 'days' : 'weeks';

/** `hours` as a number of `unit` to a tenth. A time above 0 is never shown as 0. */
export function inUnit(hours: Hours, unit: Unit): number {
  const n = Math.round((hours / HOURS_IN[unit]) * 10) / 10;
  return hours > 0 ? Math.max(0.1, n) : n;
}

/** A number of a unit with its name, in the singular for 1: "1 week", "12.9 weeks". */
export const quantity = (n: number, unit: Unit): string => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`;

/** A time as it is told, in `unit` or the one it reads best in: "7.5 weeks". */
export const timeText = (hours: Hours, unit: Unit = unitFor(hours)): string => quantity(inUnit(hours, unit), unit);

/** The range between two times in one unit: "8.6 to 11.9 weeks", and as one time when both read the same. */
export function rangeText(low: Hours, high: Hours, unit: Unit): string {
  const [a, b] = [inUnit(low, unit), inUnit(high, unit)];
  return a === b ? quantity(a, unit) : `${a} to ${quantity(b, unit)}`;
}

/** The times most visits to a step take, from the quickest to the slowest, in the unit their middle reads best in: "1.1 to 3.7
 *  hours", "2 to 5 days". */
export const spanText = (from: Hours, to: Hours): string =>
  rangeText(from, to, unitFor(Math.round(Math.sqrt(from * to) * 1e6) / 1e6));

/** A share as a whole percentage: "38%". */
export const percentText = (share: number): string => `${Math.round(share * 100)}%`;

/** The range between two shares: "30% to 45%", and as one when both read the same, "100%". */
export function percentRange(low: number, high: number): string {
  const [a, b] = [percentText(low), percentText(high)];
  return a === b ? a : `${a} to ${b}`;
}

/** How many hours make one of a unit, for the axis of a chart in that unit. */
export const hoursIn = (unit: Unit): Hours => HOURS_IN[unit];
