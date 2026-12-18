import type { Flow, Hours } from './flow.ts';
import { Heap } from './heap.ts';
import { type Made, madeCases } from './madeCases.ts';
import { busyFor, canTake, type Item, join, type Role, release, releaseAt, rolesOf } from './queues.ts';
import { type Event, letGo, MAX_VISITS, nextAt, occurNext, type State, start, waitingFor } from './run.ts';

// A simulation: all the cases a run of the flow is made of, on one clock, with each person who has a limit taking them from a
// line as flow.ts says. Every case runs by run.ts, the same rules as a case alone, so what a limit changes is only when a
// step of a limited person starts. Pure, and the same flow and run always give the same result.

// "10 years of the clock", in hours
const TEN_YEARS = 10 * 365 * 24;
const WEEK = 168;
// Hours are given to the millionth, as the engine keeps them, so that a case that starts later takes the hours it would earlier
const micro = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

/** Why a case was cut off before it reached an end: it reached `step` once more than `cap`, the most visits to one step the
 *  engine lets a case make. Such a case is neither finished nor open, so a figure of finished cases leaves it out and a view
 *  counts it on its own. */
type Cut = { kind: 'visits'; step: string; cap: number };

/** What happened to one case: its number and name, the hour it started, the end it reached (none when it stopped, or is open),
 *  its hours from start to the hour it closed (none while it is open at the end of the 10 years), the hours it waited for each
 *  person with a limit it reached, the steps it started, in order, the rules it broke, and why it was cut off, when it was. */
export type CaseResult = {
  n: number;
  name: string;
  start: Hours;
  end?: string;
  hours?: Hours;
  waited: Record<string, Hours>;
  path: string[];
  broke: string[];
  cut?: Cut;
};

/** The line in front of one person with a limit: how many wait at the end of each week from week 0 to the last week cases
 *  start in (week 0 is before any), how many reached them in a week from the hour the first did to the hour the last case
 *  started, how many they can take in a week (meetings count as their share of one, and people the hours they have over the
 *  work a case brought them), how many still wait as the last case starts, and the hours each case reached them and began, in
 *  order. A role with `people` also has how many, and the hours one of them was free again after each case, in order, so
 *  that between a case beginning and its `doneAt` one person was busy with it. */
export type Queue = {
  person: string;
  waiting: number[];
  reachedPerWeek: number;
  canTakePerWeek: number;
  waitingAtLast: number;
  reachedAt: Hours[];
  begunAt: Hours[];
  people?: number;
  doneAt?: Hours[];
};

/** A run's result: the ends and rules the flow has, each case, and the line of each person with a limit. `events` are what
 *  happened to the one case asked to be kept, when one was. */
export type SimResult = {
  weeks: number;
  ends: string[];
  rules: string[];
  cases: CaseResult[];
  queues: Queue[];
  events?: Event[];
};

type Run = { i: number; made: Made; w: State; stamp: number; seen: Set<string>; items: Item[] };
type Wake = { at: Hours; run: Run; stamp: number };

/** The result of run number `run` of `flow`: the cases `madeCases` makes, until every one is done or 10 years have gone by. */
export const simulate = (flow: Flow, run: number): SimResult => simulateCases(flow, madeCases(flow, run));

/** The result of these `made` cases, in the order they start, run together; each queue's `waiting` runs to week `weeks`. The
 *  events of the case at place `keep` in that order are kept in the result, which no figure needs: only a view that shows one. */
export function simulateCases(
  flow: Flow,
  made: readonly Made[],
  weeks = flow.volume?.weeks ?? 0,
  keep?: number,
): SimResult {
  const roles = rolesOf(flow);
  const limited = new Set(roles.map(r => r.person));
  const runs = made.map(
    (m, i): Run => ({
      i,
      made: m,
      w: start(flow, m.kase, { at: m.at, limited }),
      stamp: 0,
      seen: new Set(),
      items: [],
    }),
  );
  const heap = new Heap<Wake>((a, b) => a.at < b.at || (a.at === b.at && a.run.i < b.run.i));
  // lines up what the case has newly come to wait for, and says when it next does something
  const wake = (r: Run) => {
    for (let fresh = true; fresh; ) {
      fresh = false;
      for (const q of waitingFor(r.w)) {
        const key = `${q.step}#${q.visit}`;
        const step = flow.steps.find(s => s.id === q.step);
        const role = roles.find(x => x.person === step?.by);
        if (r.seen.has(key) || !step || !role) continue;
        r.seen.add(key);
        const work = busyFor(step, r.made.kase.takes[step.id] ?? step.takes);
        // a step that keeps none of a role's people busy needs none of them, so it goes at once, and what that lets
        // happen may queue another
        if (role.limit.kind === 'people' && work === 0) {
          letGo(r.w, q.step, q.visit, q.since);
          fresh = true;
          break;
        }
        const item: Item = { run: r.i, start: r.made.at, step, visit: q.visit, work, since: q.since };
        r.items.push(item);
        join(role, item);
      }
    }
    r.stamp++;
    const at = nextAt(r.w);
    if (at !== undefined) heap.push({ at, run: r, stamp: r.stamp });
  };
  for (const r of runs) wake(r);
  for (;;) {
    for (let top = heap.peek(); top && top.stamp !== top.run.stamp; top = heap.peek()) heap.pop();
    const soonest = heap.peek()?.at ?? Number.POSITIVE_INFINITY;
    let role: Role | undefined;
    let at = Number.POSITIVE_INFINITY;
    for (const x of roles) {
      const t = releaseAt(x);
      if (t < at) [role, at] = [x, t];
    }
    if (Math.min(soonest, at) > TEN_YEARS) break;
    if (soonest <= at) {
      const next = heap.pop();
      if (!next) break;
      occurNext(next.run.w);
      wake(next.run);
    } else if (role) {
      const woken = new Set<Run>();
      for (const item of release(role, at)) {
        const r = runs[item.run];
        if (!r) continue;
        letGo(r.w, item.step.id, item.visit, at);
        woken.add(r);
      }
      for (const r of woken) wake(r);
    }
  }
  return {
    weeks,
    ends: flow.ends.map(e => e.id),
    rules: flow.rules.map(r => r.id),
    cases: runs.map(caseOf),
    queues: roles.map(r => queueOf(r, made, weeks)),
    ...(keep === undefined ? {} : { events: runs[keep]?.w.events ?? [] }),
  };
}

function caseOf({ i, made, w, items }: Run): CaseResult {
  const waited: Record<string, Hours> = {};
  // a step still waiting when the 10 years end has waited all that time
  for (const x of items) waited[x.step.by] = (waited[x.step.by] ?? 0) + ((x.began ?? TEN_YEARS) - x.since);
  for (const [person, hours] of Object.entries(waited)) waited[person] = micro(hours);
  const end = w.ended.at(-1);
  const loop = w.events.findLast(e => e.kind === 'loop');
  return {
    n: Number(/\d+$/.exec(made.kase.id)?.[0] ?? i + 1),
    name: made.kase.name,
    start: made.at,
    ...(end === undefined ? {} : { end }),
    ...(w.done ? { hours: micro(w.at - made.at) } : {}),
    waited,
    path: w.events.flatMap(e => (e.kind === 'start' ? [e.step] : [])),
    broke: w.events.flatMap(e => (e.kind === 'broke' ? [e.rule] : [])),
    ...(loop?.kind === 'loop' ? { cut: { kind: 'visits', step: loop.step, cap: MAX_VISITS } } : {}),
  };
}

// how many of a list in order are no later than `at`
function upTo(sorted: readonly Hours[], at: Hours): number {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((sorted[mid] ?? Number.POSITIVE_INFINITY) <= at) low = mid + 1;
    else high = mid;
  }
  return low;
}

function queueOf(role: Role, made: readonly Made[], weeks: number): Queue {
  const reachedAt = role.all.map(x => x.since).toSorted((a, b) => a - b);
  const begunAt = role.all.flatMap(x => (x.began === undefined ? [] : [x.began])).toSorted((a, b) => a - b);
  const waitingAt = (at: Hours) => upTo(reachedAt, at) - upTo(begunAt, at);
  const last = Math.max(0, ...made.map(m => m.at));
  const first = reachedAt[0];
  const { limit } = role;
  const people =
    limit.kind === 'people'
      ? {
          people: limit.free.length,
          doneAt: role.all.flatMap(x => (x.done === undefined ? [] : [x.done])).toSorted((a, b) => a - b),
        }
      : {};
  return {
    person: role.person,
    // the end of week k is the Sunday midnight before hour 168k, the clock starting on a Monday
    waiting: Array.from({ length: weeks + 1 }, (_, k) => waitingAt(k * WEEK - 9)),
    // a week at least, so that a few reaching a person late don't read as a flood
    reachedPerWeek: first === undefined ? 0 : upTo(reachedAt, last) / Math.max(1, (last - first) / WEEK),
    canTakePerWeek: canTake(role),
    waitingAtLast: waitingAt(last),
    reachedAt,
    begunAt,
    ...people,
  };
}
