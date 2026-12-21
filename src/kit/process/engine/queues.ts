import { type Clock, clockOf, firstAllowed, mayStartOn, workEnd, workedBetween } from './clock.ts';
import type { Flow, Hours, Step } from './flow.ts';

// The people with a limit in a simulation and the line of cases in front of each, and when each case in a line is let go, as
// flow.ts says. Time is the engine's clock, hours since Monday 09:00 of the first week. A role lets cases go only in its
// working hours (clock.ts), and a limit counted in days counts only those hours, so a night or a weekend takes none of it. A
// role with `people` lets a case go when one of them is free, and that person is then busy for the case's work there,
// done in their working hours (work.ts). Pure but for the role a function is given, which it changes.

/** One step of one case waiting for a person: the case (its place in the run) and the hour it started, the step and which
 *  visit to it this is, the hours of work someone of a role with people is busy for it once it begins, done in their working
 *  hours, the hour it began to wait and, once it was let go, the hour it began and, for a role with people, the hour its
 *  person was free again. */
export type Item = {
  run: number;
  start: Hours;
  step: Step;
  visit: number;
  work: Hours;
  since: Hours;
  began?: Hours;
  done?: Hours;
};

type Limit =
  // `gap` working hours from one begin to the next, and `free` the hour from which the next may be
  | { kind: 'handles'; gap: Hours; free: Hours }
  // a meeting every `every` weeks on weekday `day` (Monday 0) as its working hours start, `next` being the first not yet held
  | { kind: 'meets'; every: number; upTo: number; day: number; next: number }
  // the hour from which each of its people is free, one a person
  | { kind: 'people'; free: Hours[] };

export type Role = {
  person: string;
  // the days it works and its hours on them
  clock: Clock;
  limit: Limit;
  // what it can take in a week, for a role with `handles` or `meets` (canTake)
  perWeek: number;
  waiting: Item[];
  // every item that ever waited, in the order they came
  all: Item[];
};

/** The roles of a flow, one for each person with `handles`, `meets` or `people`, in the flow's order. */
export function rolesOf(flow: Flow): Role[] {
  return flow.people.flatMap((p): Role[] => {
    const clock = clockOf(flow, p.id);
    const { days } = clock;
    const base = { person: p.id, clock, waiting: [], all: [] };
    if (p.handles) {
      const { cases, per } = p.handles;
      const day = clock.to - clock.from;
      const gap = (per === 'week' ? day * days.length : day) / cases;
      const perWeek = per === 'week' ? cases : cases * days.length;
      return [{ ...base, perWeek, limit: { kind: 'handles', gap, free: Number.NEGATIVE_INFINITY } }];
    }
    if (p.people) {
      const free = Array.from({ length: p.people.count }, () => Number.NEGATIVE_INFINITY);
      return [{ ...base, perWeek: 0, limit: { kind: 'people', free } }];
    }
    if (!p.meets) return [];
    const { everyWeeks: every, upTo } = p.meets;
    return [{ ...base, perWeek: upTo / every, limit: { kind: 'meets', every, upTo, day: days[0] ?? 0, next: 1 } }];
  });
}

/** What a role can take in a week. For one with people that is the working hours they have in a week over the working
 *  hours a case it took kept one of them busy, on average (`heldOf`), and no end (infinity) when its cases brought no work or
 *  it took none. */
export function canTake(role: Role): number {
  if (role.limit.kind !== 'people') return role.perWeek;
  const { clock } = role;
  const work = heldOf(role) ?? 0;
  const week = (clock.to - clock.from) * clock.days.length;
  return work > 0 ? (role.limit.free.length * week) / work : Number.POSITIVE_INFINITY;
}

// the working hours a case a role with people took kept one of them busy, on average, from when it began to when its person
// was free again, since all a step's work is done in working hours; none when it took none
function heldOf(role: Role): number | undefined {
  const { clock } = role;
  const held = role.all.flatMap(x =>
    x.began === undefined || x.done === undefined ? [] : [workedBetween(clock, x.began, x.done)],
  );
  return held.length === 0 ? undefined : held.reduce((sum, h) => sum + h, 0) / held.length;
}

/** The working hours each case a role took keeps it from the next: for a role with people, the hours it kept one of them busy
 *  (`heldOf`), and for one that handles a number, the working hours from one begin to the next. None for one that meets, whose
 *  cases wait for the next meeting however few come. */
export function bringsOf(role: Role): number | undefined {
  const { limit } = role;
  switch (limit.kind) {
    case 'people':
      return heldOf(role);
    case 'handles':
      return limit.gap;
    case 'meets':
      return undefined;
    default: {
      const unhandled: never = limit;
      return unhandled;
    }
  }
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
    const at = firstAllowed(role.clock, item.step, Math.max(item.since, free));
    if (!best || at < best.at) best = { at, item };
  }
  return best && best.at < Number.POSITIVE_INFINITY ? best : undefined;
}

type Meets = Extract<Limit, { kind: 'meets' }>;

// the hour of meeting k, on its weekday of every `every` weeks as the role's working hours start
const meetingAt = (clock: Clock, limit: Meets, k: number): Hours =>
  24 * (7 * k * limit.every + limit.day) + clock.from - 9;

// the next meeting that has someone to take, and its number: the first on or after the hour the first it can take began to wait
function meeting(role: Role, limit: Meets): { at: Hours; k: number } | undefined {
  const first = role.waiting.find(x => mayStartOn(x.step, limit.day));
  if (!first) return undefined;
  const start = role.clock.from - 9;
  const at = (k: number) => meetingAt(role.clock, limit, k);
  let k = Math.max(limit.next, Math.ceil(((first.since - start) / 24 - limit.day) / (7 * limit.every)));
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
    case 'people':
      return soonest(role, Math.min(...limit.free))?.at ?? Number.POSITIVE_INFINITY;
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
    limit.free = workEnd(role.clock, at, limit.gap);
  } else if (limit.kind === 'people') {
    // the one of them free longest takes it, and is busy for its work from now, in their working hours
    const one = soonest(role, Math.min(...limit.free))?.item;
    const who = limit.free.indexOf(Math.min(...limit.free));
    if (one) {
      take.push(one);
      one.done = workEnd(role.clock, at, one.work);
      limit.free[who] = one.done;
    }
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

// how many meetings a role that meets holds from hour `from` to before hour `to`
function meetingsBetween(clock: Clock, limit: Meets, from: Hours, to: Hours): number {
  let n = 0;
  for (let k = 1; meetingAt(clock, limit, k) < to; k++) if (meetingAt(clock, limit, k) >= from) n++;
  return n;
}

/** How busy a role was from hour `from` to before hour `to`, at most 1; none when it has no working hours or, for one that
 *  meets, no meeting in them. For a role with people it is the share of their working hours that one of them was busy (a person
 *  busy past the end of their hours, for a step that doesn't say how much is work, counts only the part in them). For one that
 *  handles a number it is the cases it began over those it could have, one every `gap` of its working hours. For one that
 *  meets it is the cases its meetings took over the places they had. */
export function busyShare(role: Role, from: Hours, to: Hours): number | undefined {
  const { clock, limit } = role;
  if (to <= from || clock.days.length === 0) return undefined;
  const began = role.all.filter(x => x.began !== undefined && x.began >= from && x.began < to).length;
  switch (limit.kind) {
    case 'people': {
      let busy = 0;
      for (const x of role.all)
        if (x.began !== undefined && x.done !== undefined)
          busy += workedBetween(clock, Math.max(x.began, from), Math.min(x.done, to));
      return Math.min(1, busy / (limit.free.length * workedBetween(clock, from, to)));
    }
    case 'handles':
      return Math.min(1, (began * limit.gap) / workedBetween(clock, from, to));
    case 'meets': {
      const held = meetingsBetween(clock, limit, from, to);
      return held === 0 ? undefined : Math.min(1, began / (held * limit.upTo));
    }
    default: {
      const unhandled: never = limit;
      return unhandled;
    }
  }
}
