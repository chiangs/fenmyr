import { DAYS, type Flow, type Hours, type Step } from './flow.ts';
import { mayStartOn } from './run.ts';

// The people with a limit in a simulation and the line of cases in front of each, and when each case in a line is let go, as
// flow.ts says. Time is the engine's clock, hours since Monday 09:00 of the first week. A limit counted in days counts only
// the days a role works, so a weekend takes none of it. Pure but for the role a function is given, which it changes.

/** One step of one case waiting for a person: the case (its place in the run) and the hour it started, the step and which
 *  visit to it this is, the hour it began to wait and, once it was let go, the hour it began. */
export type Item = { run: number; start: Hours; step: Step; visit: number; since: Hours; began?: Hours };

type Limit =
  // `gap` working hours from one begin to the next, and `free` the hour from which the next may be
  | { kind: 'handles'; gap: Hours; free: Hours }
  // a meeting every `every` weeks on weekday `day` (Monday 0) at 09:00, `next` being the first not yet held
  | { kind: 'meets'; every: number; upTo: number; day: number; next: number };

export type Role = {
  person: string;
  // the weekdays it works, Monday 0
  days: number[];
  limit: Limit;
  // what it can take in a week
  perWeek: number;
  waiting: Item[];
  // every item that ever waited, in the order they came
  all: Item[];
};

const dayOf = (at: Hours): number => Math.floor((at + 9) / 24);

// Monday to Friday, and the days its steps name; or only the days they name when every one of them names days
function workDays(steps: Step[]): number[] {
  const open = steps.length === 0 || steps.some(s => s.days.length === 0);
  return DAYS.flatMap((d, i) => ((i < 5 && open) || steps.some(s => s.days.includes(d)) ? [i] : []));
}

/** The roles of a flow, one for each person with `handles` or `meets`, in the flow's order. */
export function rolesOf(flow: Flow): Role[] {
  return flow.people.flatMap((p): Role[] => {
    const days = workDays(flow.steps.filter(s => s.by === p.id));
    const base = { person: p.id, days, waiting: [], all: [] };
    if (p.handles) {
      const { cases, per } = p.handles;
      const gap = (per === 'week' ? 24 * days.length : 24) / cases;
      const perWeek = per === 'week' ? cases : cases * days.length;
      return [{ ...base, perWeek, limit: { kind: 'handles', gap, free: Number.NEGATIVE_INFINITY } }];
    }
    if (!p.meets) return [];
    const { everyWeeks: every, upTo } = p.meets;
    return [{ ...base, perWeek: upTo / every, limit: { kind: 'meets', every, upTo, day: days[0] ?? 0, next: 1 } }];
  });
}

// the working hours of a role that have gone by at `at`, and the hour at which that many have: a clock that stops on the
// days it doesn't work
function worked(days: readonly number[], at: Hours): Hours {
  const day = dayOf(at);
  const before = Math.floor(day / 7) * days.length + days.filter(d => d < day % 7).length;
  return before * 24 + (days.includes(day % 7) ? at + 9 - 24 * day : 0);
}

function clockAt(days: readonly number[], hours: Hours): Hours {
  const whole = Math.floor(hours / 24);
  const day = Math.floor(whole / days.length) * 7 + (days[whole % days.length] ?? 0);
  return day * 24 - 9 + (hours - 24 * whole);
}

// the first hour from `at` on that a role works and the step may start; as the engine puts it, 09:00 of that day when not at once
function firstAllowed(days: readonly number[], step: Step, at: Hours): Hours {
  const ok = (day: number) => days.includes(day % 7) && mayStartOn(step, day);
  const today = dayOf(at);
  if (ok(today)) return at;
  for (let day = today + 1; day <= today + 7; day++) if (ok(day)) return day * 24;
  return Number.POSITIVE_INFINITY;
}

const order = (a: Item, b: Item): number => a.since - b.since || a.start - b.start || a.run - b.run;

/** Puts an item that has begun to wait in its place: first come first served by the hour it began to wait, and at one hour
 *  the case that started first, then the one with the lower place in the run. */
export function join(role: Role, item: Item) {
  let at = role.waiting.length;
  for (let prev = role.waiting[at - 1]; prev && order(prev, item) > 0; prev = role.waiting[at - 1]) at--;
  role.waiting.splice(at, 0, item);
  role.all.push(item);
}

// the item that begins first and when: the first in line that the days let begin, which doesn't hold up the others
function soonest(role: Role, free: Hours): { at: Hours; item: Item } | undefined {
  const first = role.waiting[0];
  if (!first) return undefined;
  const floor = Math.max(first.since, free);
  let best: { at: Hours; item: Item } | undefined;
  for (const item of role.waiting) {
    if (best && (best.at === floor || item.since > best.at)) break;
    const at = firstAllowed(role.days, item.step, Math.max(item.since, free));
    if (!best || at < best.at) best = { at, item };
  }
  return best && best.at < Number.POSITIVE_INFINITY ? best : undefined;
}

// the next meeting that has someone to take, and its number: the first on or after the hour the first it can take began to wait
function meeting(role: Role, limit: Extract<Limit, { kind: 'meets' }>): { at: Hours; k: number } | undefined {
  const first = role.waiting.find(x => mayStartOn(x.step, limit.day));
  if (!first) return undefined;
  const at = (k: number) => 24 * (7 * k * limit.every + limit.day);
  let k = Math.max(limit.next, Math.ceil((first.since / 24 - limit.day) / (7 * limit.every)));
  while (k > limit.next && at(k - 1) >= first.since) k--;
  while (at(k) < first.since) k++;
  return { at: at(k), k };
}

/** The hour the role next lets someone go, or never (infinity) when nobody waits who could be. */
export function releaseAt(role: Role): Hours {
  const { limit } = role;
  switch (limit.kind) {
    case 'handles':
      return soonest(role, limit.free)?.at ?? Number.POSITIVE_INFINITY;
    case 'meets':
      return meeting(role, limit)?.at ?? Number.POSITIVE_INFINITY;
    default: {
      const unhandled: never = limit;
      return unhandled;
    }
  }
}

/** Lets go at `at`, the hour `releaseAt` gave, those the role takes then, in line, and gives them. */
export function release(role: Role, at: Hours): Item[] {
  const { limit } = role;
  const take: Item[] = [];
  if (limit.kind === 'handles') {
    const one = soonest(role, limit.free)?.item;
    if (one) take.push(one);
    limit.free = clockAt(role.days, worked(role.days, at) + limit.gap);
  } else {
    const m = meeting(role, limit);
    for (const x of role.waiting)
      if (x.since <= at && mayStartOn(x.step, limit.day) && take.length < limit.upTo) take.push(x);
    limit.next = (m?.k ?? limit.next) + 1;
  }
  for (const x of take) {
    role.waiting.splice(role.waiting.indexOf(x), 1);
    x.began = at;
  }
  return take;
}
