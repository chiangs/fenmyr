import { DAYS, type Flow, type Hours, type Person, type Step } from './flow.ts';

// The clock a person works by, as flow.ts says: the days their role works and the hours of each, the flow's office day
// (09:00 to 17:00 unless a control sets another) unless their `hours` say otherwise, and round the clock for a system. The
// engine's clock is hours since Monday 09:00 of the first week, so the day of hour h is floor((h + 9) / 24) with Monday 0.
// A step's work counts only in its person's working hours, and waiting runs round the clock, so a step ends when its
// `takes` has gone by on the clock and its work is done on theirs (stepEnd). Pure.

/** The weekdays a role works (Monday 0, in order) and the hours of the day it works on each, `from` to `to`. */
export type Clock = { days: readonly number[]; from: Hours; to: Hours };

/** The names of the weekdays, Monday 0, in the order of `DAYS`, as a person says them. */
export const DAY_NAMES: readonly string[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** The hours a person works when nobody said: an office day. */
export const OFFICE_HOURS = { from: 9, to: 17 } as const;
const ROUND_THE_CLOCK = { from: 0, to: 24 } as const;

const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;
const dayOf = (at: Hours): number => Math.floor((at + 9) / 24);

/** Whether `step` may start on day number `day` of the clock (Monday 0 of the first week). */
export const mayStartOn = (step: Step, day: number): boolean =>
  step.days.length === 0 || step.days.some(d => d === DAYS[day % 7]);

/** The days a role works: Monday to Friday and the days its steps name, or only the days they name when every one of them
 *  names days. */
function workDays(steps: readonly Step[]): number[] {
  const open = steps.length === 0 || steps.some(s => s.days.length === 0);
  return DAYS.flatMap((d, i) => ((i < 5 && open) || steps.some(s => s.days.includes(d)) ? [i] : []));
}

/** The office day of `flow`: the one a control set, or 09:00 to 17:00. */
export const officeOf = (flow: Flow): { from: Hours; to: Hours } => flow.office ?? OFFICE_HOURS;

/** The hours of the day a person works: their own, round the clock for a system, or else the flow's office day. */
const hoursOf = (flow: Flow, p: Person | undefined): { from: Hours; to: Hours } =>
  p?.hours ?? (p?.system ? ROUND_THE_CLOCK : officeOf(flow));

// a flow is never changed once made, so each person's clock is worked out once for it
const clocks = new WeakMap<Flow, Map<string, Clock>>();

/** The clock of the person `id` of `flow`. */
export function clockOf(flow: Flow, id: string): Clock {
  const known = clocks.get(flow) ?? new Map<string, Clock>();
  clocks.set(flow, known);
  const had = known.get(id);
  if (had) return had;
  const person = flow.people.find(p => p.id === id);
  const { from, to } = hoursOf(flow, person);
  const steps = flow.steps.filter(s => s.by === id);
  // a system works every day too, unless every step of its names days
  const days = person?.system && steps.every(s => s.days.length === 0) ? [0, 1, 2, 3, 4, 5, 6] : workDays(steps);
  const clock = { days, from, to };
  known.set(id, clock);
  return clock;
}

/** The working hours of `clock` that have gone by at `at`, counted from the Monday midnight before the first week: a clock
 *  that stops outside them. */
export function worked(clock: Clock, at: Hours): Hours {
  const day = dayOf(at);
  const week = Math.floor(day / 7);
  const weekday = day - 7 * week;
  const length = clock.to - clock.from;
  const before = week * clock.days.length + clock.days.filter(d => d < weekday).length;
  const today = clock.days.includes(weekday) ? Math.min(length, Math.max(0, at + 9 - 24 * day - clock.from)) : 0;
  return before * length + today;
}

// The hour at which `hours` of working time have gone by. Where that is the end of one day's hours and the start of the
// next's, `end` gives the first, where work done finishes, and `start` the second, where work can begin.
function hourAt(clock: Clock, hours: Hours, edge: 'start' | 'end'): Hours {
  const length = clock.to - clock.from;
  const count = clock.days.length;
  if (count === 0 || length <= 0) return Number.POSITIVE_INFINITY;
  const whole = tick(hours / length);
  const k = Math.max(0, edge === 'end' ? Math.ceil(whole) - 1 : Math.floor(whole));
  const day = Math.floor(k / count) * 7 + (clock.days[k % count] ?? 0);
  return day * 24 + clock.from - 9 + (hours - k * length);
}

/** The hour at which `hours` of the working hours of `clock` have gone by, counted from the Monday midnight before the first
 *  week, as `worked` counts them: where one day's hours end and the next's start, the start. */
export const hourOf = (clock: Clock, hours: Hours): Hours => tick(hourAt(clock, hours, 'start'));

/** The first hour from `at` on that is in the working hours of `clock`: `at` itself when it is, and the start of the next
 *  day's hours when not. The end of a day's hours is not in them. */
export const openAt = (clock: Clock, at: Hours): Hours => tick(hourAt(clock, worked(clock, at), 'start'));

/** The hour `work` hours of working time after `at` end: `at` itself for none. */
export const workEnd = (clock: Clock, at: Hours, work: Hours): Hours =>
  work <= 0 ? at : tick(hourAt(clock, worked(clock, at) + work, 'end'));

/** The working hours of `clock` from `from` to `to`. */
export const workedBetween = (clock: Clock, from: Hours, to: Hours): Hours =>
  to <= from ? 0 : worked(clock, to) - worked(clock, from);

/** The hours of work in a step that takes `takes` and is all work, begun when `clock` first opens: what a person on it works
 *  from then until the step has run for `takes`. Two days at 09:00 to 17:00 are 16. */
export const workingIn = (clock: Clock, takes: Hours): Hours => {
  const open = openAt(clock, 0);
  return tick(workedBetween(clock, open, open + takes));
};

/** The clock hours `work` hours of work take when begun at each quarter of an hour of a week that `clock` works in, from the
 *  quickest: begun late in a day it runs on into the next. Just `work` for a clock with no working hour. */
export function spansOf(clock: Clock, work: Hours): Hours[] {
  const spans: Hours[] = [];
  for (let q = 0; q < 7 * 24 * 4; q++) {
    const at = q / 4 - 9;
    if (openAt(clock, at) === at) spans.push(tick(workEnd(clock, at, work) - at));
  }
  return spans.length === 0 ? [work] : spans.toSorted((a, b) => a - b);
}

/** How long, on average over `spans`, a step that takes `takes` waits after its work is done: none for a visit whose work
 *  runs past its time. */
export const waitAfter = (spans: readonly Hours[], takes: Hours): Hours =>
  spans.length === 0 ? 0 : tick(spans.reduce((sum, s) => sum + Math.max(0, takes - s), 0) / spans.length);

/** The time a step must take for its visits to wait `wait` after their work on average, as `waitAfter` counts it. It is the
 *  quickest span for a wait of none, since a step that takes less than that leaves no visit waiting. */
export function takesFor(spans: readonly Hours[], wait: Hours): Hours {
  // only the spans below the answer wait, so with the quickest `i + 1` of them its time is what makes their waits add up to
  // `wait` in all, and it is the one that comes in under the next span
  let sum = 0;
  for (const [i, span] of spans.entries()) {
    sum += span;
    const takes = (spans.length * wait + sum) / (i + 1);
    if (takes <= (spans[i + 1] ?? Number.POSITIVE_INFINITY)) return tick(Math.max(takes, spans[0] ?? 0));
  }
  return wait;
}

/** How many hours make a day and a week of a step's work: its role's working day, and that many times the days they work.
 *  A system's are 24 and 168, as on the clock, and so are those of a step nobody does. */
export function workUnits(flow: Flow, step: string): { day: Hours; week: Hours } {
  const by = flow.steps.find(s => s.id === step)?.by;
  const clock = by === undefined ? undefined : clockOf(flow, by);
  const day = clock ? clock.to - clock.from : 0;
  // a role that never works has no day to count by
  return day > 0 && clock && clock.days.length > 0
    ? { day: tick(day), week: tick(day * clock.days.length) }
    : { day: 24, week: 168 };
}

/** The pieces of time, in order, that `work` hours begun at `at` are done in: one for each working day it runs into. */
export function workPieces(clock: Clock, at: Hours, work: Hours): [Hours, Hours][] {
  const pieces: [Hours, Hours][] = [];
  const end = workEnd(clock, at, work);
  for (let t = openAt(clock, at); t < end; t = openAt(clock, t)) {
    const close = Math.min(end, dayOf(t) * 24 + clock.to - 9);
    pieces.push([t, close]);
    t = close;
  }
  return pieces;
}

/** The hour a step begun at `start` finishes, when it takes `takes` and `work` of that is work: once `takes` has gone by on the
 *  clock and its work is done in working hours. A step that doesn't say how much is work takes `takes` on the clock. */
export const stepEnd = (clock: Clock, start: Hours, takes: Hours, work: Hours | undefined): Hours =>
  work === undefined
    ? tick(start + takes)
    : Math.max(tick(start + takes), workEnd(clock, start, Math.min(work, takes)));

/** The hour a step reached at `at` starts when nobody holds it. One that someone does, which takes time and is not a wait
 *  (`busy`), starts in its person's hours on a day it may start: at once when it is reached in them, or else as their next
 *  day's hours begin. Any other starts at once on a day it may start, or else at the start of its person's hours on the next
 *  such day. Its work, if it says it has some, is done in their hours (stepEnd). */
export function startsAt(step: Step, clock: Clock, at: Hours, busy = false): Hours {
  const open = busy ? firstAllowed(clock, step, at) : Number.POSITIVE_INFINITY;
  if (open < Number.POSITIVE_INFINITY) return open;
  const today = dayOf(at);
  if (mayStartOn(step, today)) return at;
  for (let day = today + 1; day <= today + 7; day++) if (mayStartOn(step, day)) return day * 24 + clock.from - 9;
  return at;
}

/** The first hour from `at` on when a role on `clock` can begin `step`: in its working hours, on a day the step may start;
 *  never (infinity) when there is none. */
export function firstAllowed(clock: Clock, step: Step, at: Hours): Hours {
  let t = openAt(clock, at);
  for (let i = 0; i < 8 && t < Number.POSITIVE_INFINITY; i++) {
    if (mayStartOn(step, dayOf(t))) return t;
    t = openAt(clock, (dayOf(t) + 1) * 24 - 9);
  }
  return Number.POSITIVE_INFINITY;
}

/** The two parts of a wait from `since` to `start` for `step` to begin: `until`, the part after the first hour its person works
 *  at or after `since`, which is a wait for the step's own days, and `day`, the rest, which is a wait for their hours. A person's
 *  hours are counted on Monday to Friday and the days their clock works, so a step that may start only on Mondays waits for
 *  Monday even when its person works on no other day. A step that names no days has no day of its own to wait for. */
export function dayWait(clock: Clock, step: Step, since: Hours, start: Hours): { day: Hours; until: Hours } {
  const wait = tick(start - since);
  if (step.days.length === 0 || wait <= 0) return { day: wait, until: 0 };
  const days = [...new Set([0, 1, 2, 3, 4, ...clock.days])].toSorted((a, b) => a - b);
  const first = openAt({ ...clock, days }, since);
  const until = first < start ? tick(start - first) : 0;
  return { day: tick(wait - until), until };
}
