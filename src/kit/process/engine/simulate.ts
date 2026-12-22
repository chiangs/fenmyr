import { warmWeeks } from './arrivals.ts';
import { clockOf, firstAllowed, stepEnd } from './clock.ts';
import type { Flow, Hours, Step } from './flow.ts';
import { Heap } from './heap.ts';
import { type Made, madeCases, type Place, placesFrom } from './madeCases.ts';
import { mainPath } from './mainPath.ts';
import { busyShare, canTake, type Item, join, type Role, release, releaseAt, rolesOf } from './queues.ts';
import { type Event, letGo, MAX_VISITS, nextAt, occurNext, type State, start, waitingFor } from './run.ts';
import { covered, hasWork, visitOf, type Work, workIn, workSpans } from './work.ts';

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
 *  its hours from start to the hour it closed (none while it is open at the end of the 10 years), the hours someone was
 *  working on it (work.ts: pieces of work at once count once, and a step that doesn't say how much is work counts none; left
 *  out when none), the hours it waited for each person with a limit it reached, the steps it started, in order, the rules it
 *  broke, and why it was cut off, when it was. */
export type CaseResult = {
  n: number;
  name: string;
  start: Hours;
  end?: string;
  hours?: Hours;
  worked?: Hours;
  waited: Record<string, Hours>;
  // of each person who has people or handles a number, the hours before they could first have begun it, in their hours on a
  // day the step may start; none for one who meets, who begins a case only at a meeting, so that all they made it wait is for
  // the next meeting, which meeting more often would shorten
  closed?: Record<string, Hours>;
  path: string[];
  broke: string[];
  cut?: Cut;
};

/** The line in front of one person with a limit: how many wait at the end of each week from week 0 to the last week cases
 *  start in (week 0 is before any), how many reached them in a week from the hour the first did to the hour the last case
 *  started, how many they can take in a week (meetings count as their share of one, and people the working hours they have over
 *  the working hours a case held one of them), how many still wait as the last case starts, and the hours each case reached
 *  them and began, in order. A role with `people` also has how many, and the hours one of them was free again after each case,
 *  in order, so that between a case beginning and its `doneAt` one person was busy with it. Each also has `busy`, how busy it
 *  was over the weeks after the warm-up, at most 1 (queues.ts `busyShare`: the share of a role with people's working hours, on
 *  the days the role works, that one of them was busy, of the number a role that handles one can take that it took, of the
 *  places at the meetings of one that meets that its cases took). */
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
  busy?: number;
};

/** Where the time of the cases that reached `end` went at `step`, added up over every visit of theirs: the hours they waited in
 *  its person's line before it began (`line`), of those the hours before its person could first have begun it, in their hours
 *  on a day the step may start, which more people wouldn't shorten (`closed`; none for a person who meets), its work (`work`,
 *  said or guessed, work.ts), the nights and weekends that work pauses over, outside its person's hours (`paused`), the rest
 *  of its time, which keeps nobody busy (`rest`), and the time of a step that doesn't say how much of it is work (`untold`).
 *  A case cut off is in none. */
export type StepTime = {
  end: string;
  step: string;
  line: Hours;
  closed: Hours;
  work: Hours;
  paused: Hours;
  rest: Hours;
  untold: Hours;
};

/** A run's result: the ends and rules the flow has, each case the figures are of, the line of each person with a limit, and
 *  where the time of those cases that finished went step by step (`steps`, which a result made by hand may leave out).
 *  `leftOut` are the cases the figures leave out, in the order they started: any in progress when the run began, and those
 *  that started in the warm-up, while the queues fill from empty (arrivals.ts). `events` are what happened to the one case
 *  asked to be kept, when one was. */
export type SimResult = {
  weeks: number;
  ends: string[];
  rules: string[];
  cases: CaseResult[];
  leftOut?: CaseResult[];
  queues: Queue[];
  steps?: StepTime[];
  events?: Event[];
};

type Run = { i: number; made: Made; w: State; stamp: number; seen: Set<string>; items: Item[] };
type Wake = { at: Hours; run: Run; stamp: number };

/** The cases run number `run` of `flow` is made of, those in progress placed along its main path, as `simulate` runs them. */
export const madeFor = (flow: Flow, run: number): Made[] =>
  madeCases(flow, run, flow.volume?.inProgress ? placesOf(flow) : []);

/** The result of run number `run` of `flow`: the cases `madeFor` makes, until every one is done or 10 years have gone by,
 *  with those of its warm-up left out of the figures. */
export const simulate = (flow: Flow, run: number): SimResult =>
  simulateCases(flow, madeFor(flow, run), undefined, undefined, flow.volume ? warmWeeks(flow.volume) : 0);

const placed = new WeakMap<Flow, Place[]>();
// Where a case in progress may be as a run of `flow` begins: on its main path, as likely as the cases of its run 0 with none
// in progress were to spend their time there, which is how a process that has run a while holds its cases.
function placesOf(flow: Flow): Place[] {
  const known = placed.get(flow);
  if (known) return known;
  if (!flow.volume) return [];
  const { inProgress: _, ...volume } = flow.volume;
  const plain = { ...flow, volume };
  const r = simulateCases(plain, madeCases(plain, 0), undefined, undefined, warmWeeks(volume), true);
  const places = placesFrom(flow, r.steps ?? [], mainPath(flow));
  placed.set(flow, places);
  return places;
}

/** The result of these `made` cases, in the order they start, run together; each queue's `waiting` runs to week `weeks`. The
 *  events of the case at place `keep` in that order are kept in the result, which no figure needs: only a view that shows one.
 *  The cases already in progress, and those that start in the first `warm` weeks, are left out of the figures. With `times`,
 *  `steps` says where the time went even when the flow says nothing of work. */
export function simulateCases(
  flow: Flow,
  made: readonly Made[],
  weeks = flow.volume?.weeks ?? 0,
  keep?: number,
  warm = 0,
  times = false,
): SimResult {
  const roles = rolesOf(flow);
  // a flow that says nothing of work has no work to add up, so its runs skip looking for it
  const working = times || hasWork(flow);
  const byId = new Map(flow.steps.map(st => [st.id, st]));
  const limited = new Set(roles.map(r => r.person));
  const runs = made.map(
    (m, i): Run => ({
      i,
      made: m,
      w: start(flow, m.kase, {
        at: m.at,
        limited,
        ...(m.luck ? { luck: m.luck } : {}),
        ...(m.from ? { from: m.from } : {}),
        ...(m.left ? { left: m.left } : {}),
      }),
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
        const now = visitOf(flow, step, r.made.kase, q.visit, r.made.luck, r.made.left);
        const work = now.work ?? 0;
        // one person who has no limit, as a guess tries them, is held for a step that says no work for its own time
        const timed =
          now.work === undefined && flow.people.find(p => p.id === step.by)?.asTimed ? now.takes : undefined;
        // a case placed partway through a step is already in it, so a meeting or a count a week it would have waited for
        // does not hold it back again
        const begun = q.visit === 1 && r.made.left?.step === step.id;
        // a step that keeps none of a role's people busy needs none of them, so it goes at once, and what that lets
        // happen may queue another
        if ((role.limit.kind === 'people' && work === 0 && !timed) || (begun && role.limit.kind !== 'people')) {
          letGo(r.w, q.step, q.visit, q.since);
          fresh = true;
          break;
        }
        const item: Item = {
          run: r.i,
          start: r.made.at,
          step,
          visit: q.visit,
          work,
          since: q.since,
          ...(timed ? { timed } : {}),
        };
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
  const seen = runs.map(r => (working ? visitsOf(flow, byId, r) : []));
  const counted = runs.map(r => !r.made.going && r.made.at >= warm * WEEK);
  const meets = new Set(roles.filter(r => r.limit.kind === 'meets').map(r => r.person));
  const cases = runs.map((r, n) => caseOf(r, seen[n] ?? [], flow, meets));
  const leftOut = cases.filter((_, n) => !counted[n]);
  return {
    weeks,
    ends: flow.ends.map(e => e.id),
    rules: flow.rules.map(r => r.id),
    cases: cases.filter((_, n) => counted[n]),
    ...(leftOut.length > 0 ? { leftOut } : {}),
    queues: roles.map(r => queueOf(r, made, weeks, warm)),
    ...(working
      ? {
          steps: stepTimes(
            runs.filter((_, n) => counted[n]),
            seen.filter((_, n) => counted[n]),
            flow,
            meets,
          ),
        }
      : {}),
    ...(keep === undefined ? {} : { events: runs[keep]?.w.events ?? [] }),
  };
}

type Visit = { at: Hours; step: Step; took: Hours; work: Work | undefined; spans: [Hours, Hours][]; day: Hours };

// the visits a case started, with the hours each took in it, the work of them and when that work was done; a step's visits
// start in the order they were reached, so the nth start of a step is its nth visit
function visitsOf(flow: Flow, steps: ReadonlyMap<string, Step>, { made, w }: Run): Visit[] {
  const out: Visit[] = [];
  const visits = new Map<string, number>();
  for (const e of w.events) {
    const step = e.kind === 'start' ? steps.get(e.step) : undefined;
    if (e.kind !== 'start' || !step) continue;
    const visit = (visits.get(step.id) ?? 0) + 1;
    visits.set(step.id, visit);
    const now = visitOf(flow, step, made.kase, visit, made.luck, made.left);
    const work = workIn(flow, now, now.takes);
    const took = stepEnd(clockOf(flow, step.by), e.at, now.takes, now.work) - e.at;
    out.push({ at: e.at, step, took, work, spans: workSpans(flow, now, e.at, work), day: e.day ?? 0 });
  }
  return out;
}

// the hour `x` could first have been begun: when its role is next at work on a day its step may start, or when it was
const openOf = (flow: Flow, x: Item): Hours =>
  Math.min(x.began ?? TEN_YEARS, firstAllowed(clockOf(flow, x.step.by), x.step, x.since));

function caseOf(r: Run, visits: readonly Visit[], flow: Flow, meets: ReadonlySet<string>): CaseResult {
  const { i, made, w, items } = r;
  const worked = covered(visits.flatMap(v => v.spans));
  const waited: Record<string, Hours> = {};
  // a step still waiting when the 10 years end has waited all that time
  for (const x of items) waited[x.step.by] = (waited[x.step.by] ?? 0) + ((x.began ?? TEN_YEARS) - x.since);
  for (const [person, hours] of Object.entries(waited)) waited[person] = micro(hours);
  const closed: Record<string, Hours> = {};
  for (const x of items) {
    const by = x.step.by;
    if (meets.has(by)) continue;
    const open = openOf(flow, x);
    closed[by] = micro((closed[by] ?? 0) + open - x.since);
  }
  const end = w.ended.at(-1);
  const loop = w.events.findLast(e => e.kind === 'loop');
  return {
    n: Number(/\d+$/.exec(made.kase.id)?.[0] ?? i + 1),
    name: made.kase.name,
    start: made.at,
    ...(end === undefined ? {} : { end }),
    ...(w.done ? { hours: micro(w.at - made.at) } : {}),
    ...(worked > 0 ? { worked } : {}),
    waited,
    closed,
    path: w.events.flatMap(e => (e.kind === 'start' ? [e.step] : [])),
    broke: w.events.flatMap(e => (e.kind === 'broke' ? [e.rule] : [])),
    ...(loop?.kind === 'loop' ? { cut: { kind: 'visits', step: loop.step, cap: MAX_VISITS } } : {}),
  };
}

function stepTimes(
  runs: readonly Run[],
  seen: readonly (readonly Visit[])[],
  flow: Flow,
  meets: ReadonlySet<string>,
): StepTime[] {
  const rows = new Map<string, Map<string, StepTime>>();
  const row = (end: string, step: string): StepTime => {
    const at = rows.get(end) ?? new Map<string, StepTime>();
    rows.set(end, at);
    const got = at.get(step) ?? { end, step, line: 0, closed: 0, work: 0, paused: 0, rest: 0, untold: 0 };
    at.set(step, got);
    return got;
  };
  runs.forEach((r, n) => {
    const end = r.w.ended.at(-1);
    if (end === undefined || !r.w.done || r.w.events.some(e => e.kind === 'loop')) return;
    for (const v of seen[n] ?? []) {
      const t = row(end, v.step.id);
      // a step with no limit that waited for its person's day to begin waited for nobody else
      t.line += v.day;
      t.closed += v.day;
      if (v.work) {
        // the work's own span runs to its last piece, its nights included, and what the step takes after that is the wait
        const span = Math.max(v.work.hours, (v.spans.at(-1)?.[1] ?? v.at) - v.at);
        t.work += v.work.hours;
        t.paused += span - v.work.hours;
        t.rest += v.took - span;
      } else t.untold += v.took;
    }
    for (const x of r.items) {
      const t = row(end, x.step.id);
      t.line += (x.began ?? x.since) - x.since;
      if (!meets.has(x.step.by)) t.closed += openOf(flow, x) - x.since;
    }
  });
  return [...rows.values()].flatMap(at =>
    [...at.values()].map(t => ({
      ...t,
      line: micro(t.line),
      closed: micro(t.closed),
      work: micro(t.work),
      paused: micro(t.paused),
      rest: micro(t.rest),
      untold: micro(t.untold),
    })),
  );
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

function queueOf(role: Role, made: readonly Made[], weeks: number, warm: number): Queue {
  const reachedAt = role.all.map(x => x.since).toSorted((a, b) => a - b);
  const begunAt = role.all.flatMap(x => (x.began === undefined ? [] : [x.began])).toSorted((a, b) => a - b);
  const waitingAt = (at: Hours) => upTo(reachedAt, at) - upTo(begunAt, at);
  const last = Math.max(0, ...made.map(m => m.at));
  const first = reachedAt[0];
  const { limit } = role;
  const busy = busyShare(role, warm * WEEK, weeks * WEEK);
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
    ...(busy === undefined ? {} : { busy }),
  };
}
