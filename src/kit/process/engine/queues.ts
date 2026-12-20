import { type Clock, clockOf, firstAllowed, mayStartOn, workEnd, workedBetween } from './clock.ts';
import type { Flow, Hours, Step } from './flow.ts';

// The people with a limit in a simulation and the line of cases in front of each, and when each case in a line is let go, as
// flow.ts says. Time is the engine's clock, hours since Monday 09:00 of the first week. A role lets cases go only in its
// working hours (clock.ts), and a limit counted in days counts only those hours, so a night or a weekend takes none of it. A
// role with `people` lets a case go when one of them is free, and that person is then busy for the case's work there
// (busyFor), done in their working hours. Pure but for the role a function is given, which it changes.

/** One step of one case waiting for a person: the case (its place in the run) and the hour it started, the step and which
 *  visit to it this is, the hours someone of a role with people is busy for it once it begins and whether those are work done
 *  in working hours (`clocked`: a step that says how much is work) or all of the step's time on the clock, the hour it began
 *  to wait and, once it was let go, the hour it began and, for a role with people, the hour its person was free again. */
export type Item = {
  run: number;
  start: Hours;
  step: Step;
  visit: number;
  work: Hours;
  clocked: boolean;
  since: Hours;
  began?: Hours;
  done?: Hours;
};

/** The hours a person of a role with `people` is busy for one visit to `step`, which takes `takes` in its case: its `work`, or
 *  all of `takes` when it has none (flow.ts), and never more than `takes`. */
export const busyFor = (step: Step, takes: Hours): Hours => Math.min(step.work ?? takes * (step.hold ?? 1), takes);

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
 *  hours a case it took kept one of them busy, on average (a step that doesn't say how much is work holds its person on past
 *  their hours, which take none of them), and no end (infinity) when its cases brought no work or it took none. */
export function canTake(role: Role): number {
  if (role.limit.kind !== 'people') return role.perWeek;
  const { clock } = role;
  const held = role.all.flatMap(x =>
    x.began === undefined || x.done === undefined ? [] : [workedBetween(clock, x.began, x.done)],
  );
  const work = held.reduce((sum, h) => sum + h, 0) / held.length;
  const week = (clock.to - clock.from) * clock.days.length;
  return work > 0 ? (role.limit.free.length * week) / work : Number.POSITIVE_INFINITY;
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

// the next meeting that has someone to take, and its number: the first on or after the hour the first it can take began to wait
function meeting(role: Role, limit: Extract<Limit, { kind: 'meets' }>): { at: Hours; k: number } | undefined {
  const first = role.waiting.find(x => mayStartOn(x.step, limit.day));
  if (!first) return undefined;
  const start = role.clock.from - 9;
  const at = (k: number) => 24 * (7 * k * limit.every + limit.day) + start;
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
      one.done = one.clocked ? workEnd(role.clock, at, one.work) : Math.round((at + one.work) * 1e6) / 1e6;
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
