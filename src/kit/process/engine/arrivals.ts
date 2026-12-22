import { type Clock, hourOf, officeOf, worked } from './clock.ts';
import type { Flow, Hours, Volume } from './flow.ts';
import { draw } from './luck.ts';

// When the cases of a run come in: a Poisson process at the volume's rate, so the count varies from week to week and cases
// sometimes come close together, as real arrivals do. Cases come in only in the flow's office day, Monday to Friday, or in
// every hour of every day when its volume says so, at the week's rate spread over those hours, and the rate of a week is the
// volume's or that of a busy period it is in. Pure.

/** Every hour of every day: when cases come in for a flow whose volume says they come in at any hour. */
export const ALWAYS: Clock = { days: [0, 1, 2, 3, 4, 5, 6], from: 0, to: 24 };

/** The hours cases of `flow` come in: its office day, Monday to Friday, unless its volume says any hour. */
export const arrivalClock = (flow: Flow): Clock =>
  flow.volume?.arrive?.at === 'always' ? ALWAYS : { days: [0, 1, 2, 3, 4], ...officeOf(flow) };

/** How many cases come in on average in each week of `volume`, from the first: its `perWeek`, or a busy period's. */
export function weekRates(volume: Pick<Volume, 'perWeek' | 'weeks' | 'busy'>): number[] {
  const rates = Array.from({ length: volume.weeks }, () => volume.perWeek);
  for (const b of volume.busy ?? [])
    for (let w = b.fromWeek; w <= Math.min(b.toWeek, volume.weeks); w++) rates[w - 1] = b.perWeek;
  return rates;
}

/** How many cases `volume` makes in a run on average: what each week's rate adds up to. */
export const expectedCases = (volume: Pick<Volume, 'perWeek' | 'weeks' | 'busy'>): number =>
  weekRates(volume).reduce((a, b) => a + b, 0);

/** The hours on the engine's clock that the cases of run number `run` come in, in order, at `rates` a week for as many weeks
 *  as it has, in the hours `open` of each week. Case n comes in after a gap drawn for it from an exponential spread, measured
 *  in cases expected (so at a week's rate it is that many of its open hours), which gives a Poisson count in any stretch of
 *  time; each is on the quarter hour before. Since case n's gap is drawn for it alone, the same run comes in at the same hours
 *  wherever the rates are the same, and a run cut short after some weeks starts the same cases in them. */
export function arrivals(rates: readonly number[], run: number, open: Clock): Hours[] {
  const at: Hours[] = [];
  const hours = (open.to - open.from) * open.days.length;
  // the open hours before hour 0 of the clock, Monday 09:00, which come in the week after
  const before = worked(open, 0);
  // `upTo` is how many cases the weeks before `week` expect, and `expected` the sum so far of the gaps drawn
  let [week, upTo, expected] = [0, 0, 0];
  for (let n = 1; ; n++) {
    expected -= Math.log(1 - draw(run, n, 'gap'));
    while (week < rates.length && upTo + (rates[week] ?? 0) <= expected) upTo += rates[week++] ?? 0;
    const rate = rates[week];
    if (rate === undefined) return at;
    const into = ((expected - upTo) / rate) * hours;
    at.push(hourOf(open, before + week * hours + Math.floor(into * 4) / 4));
  }
}

/** The weeks at the start of a run whose cases the figures leave out while the queues fill, since a run starts empty: the
 *  first quarter of `weeks`, rounded down, or none when the run starts with cases already in progress. */
export const warmWeeks = (volume: Pick<Volume, 'weeks' | 'inProgress'>): number =>
  volume.inProgress ? 0 : Math.floor(volume.weeks / 4);
