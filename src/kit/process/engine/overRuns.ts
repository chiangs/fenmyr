import type { Hours } from './flow.ts';
import type { CaseResult, SimResult } from './simulate.ts';

// What many runs of a simulation say together, as data for a view to word. Each figure is worked out in every run and then
// given as the run in the middle and the range 8 in 10 runs fall in, so that a person sees how far luck moves it; the one
// exception is the cases themselves, pooled over every run, since a single case is what a person asks about. A run with
// nothing to measure (no case of its kind finished) leaves that figure out of the runs it is given for, and when no run has
// one the figure is none, never 0 or NaN. A case cut off for reaching one step too often finished nothing, so it is in no
// figure of time and is counted on its own. Pure.

/** A figure over runs: that of the middle run, and the range 8 in 10 runs fall in (the 10th to the 90th of them). */
export type Spread = { middle: number; low: number; high: number };

/** How many dots a strip of single cases has: each stands for 1 in 20 of them, a quantile dotplot (Kay et al. 2016). */
export const DOTS = 20;

/** Every case of one kind that finished, in every run together, as a strip of dots draws them: the `dots`, from the quickest,
 *  and `half`, the time half of the cases are done within. */
type Cases = { dots: Hours[]; half: Hours };

/** The `n` of `sorted` that a strip of dots shows: for the i-th dot, the least that (i + ½) in n of them are no more than, by
 *  the nearest rank the ranges are taken by; every one of them when there are no more than `n`. */
export function dotValues(sorted: ArrayLike<number>, n = DOTS): number[] {
  if (sorted.length <= n) return Array.from(sorted);
  return Array.from({ length: n }, (_, i) => nearest(sorted, ((i + 0.5) * 100) / n) ?? 0);
}

/** The cases of one kind that finished: how many, the middle case's time, the time the slowest tenth take over, the share
 *  within the target, and the share of its time someone was working on the middle case by that share (`working`), each from
 *  the runs that had any. `cases` is every one of them over all the runs, for a view that draws them one by one; none when no
 *  run has one. */
type Times = {
  count: Spread;
  typical?: Spread;
  cases?: Cases;
  slowTenth?: Spread;
  within?: Spread;
  working?: Spread;
};

export type Over = {
  runs: number;
  // how many cases each run made, which varies as arrivals do (arrivals.ts), and how many of them the figures are of, without
  // those left out while the queues fill or in progress as the run began
  made: Spread;
  counted: Spread;
  // the cases that reached an end, and those that reached each end of the flow
  finished: Times;
  ends: { end: string; times: Times }[];
  // the share of the cases that closed that broke each rule of the flow
  rules: { rule: string; share?: Spread }[];
  // how many cases are open when the clock stops
  open: Spread;
  // the cases cut off for reaching one step too often: how many in each run, how many runs had any, their share of all the
  // cases of every run, and the step most of them were cut off at (none when no case was)
  cut: { count: Spread; runs: number; share: number; step?: string };
  // the run whose typical time is the middle one, which a view may draw; none when no run has a finished case
  middleRun?: number;
  // for each person with a limit: the hours a case that reached them waited on average, the part of it from when they could
  // have begun it (`inLine`, which more people would shorten; all of it for one who meets, and for a case with no `closed`)
  // and the part before that (`day`: the hours until their working day began, on a day the step may start; none for one who
  // meets),
  // how many wait as the last case starts, whether more reach them than they can take in at least 9 of 10 runs, so that
  // their line keeps growing, and how busy they were
  people: {
    person: string;
    wait?: Spread;
    inLine?: Spread;
    day?: Spread;
    waitingAtLast: Spread;
    growing: boolean;
    busy?: Spread;
  }[];
};

type Entry = { value: number; run: number };

/** Whether `n` of `runs` runs are 9 in 10 or more, which a line must grow in to be said to keep growing. */
export const inMostRuns = (n: number, runs: number): boolean => n * 10 >= runs * 9;

/** The nearest rank: the least value that `pct` in 100 of `sorted` are no more than, which is always one of them. */
export const nearest = <T>(sorted: ArrayLike<T>, pct: number): T | undefined =>
  sorted[Math.max(1, Math.ceil((pct * sorted.length) / 100)) - 1];

const byValue = (entries: readonly Entry[]): Entry[] => entries.toSorted((a, b) => a.value - b.value || a.run - b.run);

function spread(entries: readonly Entry[]): Spread | undefined {
  const sorted = byValue(entries);
  const [middle, low, high] = [50, 10, 90].map(p => nearest(sorted, p)?.value);
  return middle === undefined || low === undefined || high === undefined ? undefined : { middle, low, high };
}

// the figure of each run that has one
const over = (runs: readonly (number | undefined)[]): Spread | undefined =>
  spread(runs.flatMap((value, run) => (value === undefined ? [] : [{ value, run }])));

/** The spread of a figure one number from each run gives, for a view that works one out of its own. */
export const spreadOf = (runs: readonly number[]): Spread | undefined => over(runs);

// a figure every run has, such as a count, which is only asked for when there are runs
const always = (runs: readonly number[]): Spread => over(runs) ?? { middle: 0, low: 0, high: 0 };

// the share of its time someone was working on each case that finished and took any time
const workShares = (cases: readonly CaseResult[]): number[] =>
  cases.flatMap(c => (c.hours !== undefined && c.hours > 0 ? [(c.worked ?? 0) / c.hours] : []));

function timesOf(runs: readonly CaseResult[][], target: Hours | undefined): Times {
  // a typed array sorts numbers without a comparator, which is several times quicker over the thousands of cases of a run
  const sorted = runs.map(cases => Array.from(Float64Array.from(cases.map(c => c.hours ?? 0)).sort()));
  const each = (figure: (hours: Hours[]) => number | undefined) =>
    over(sorted.map(hours => (hours.length === 0 ? undefined : figure(hours))));
  const typical = each(h => nearest(h, 50));
  // every run's cases in one typed array, sorted together without a comparator, whatever run each came from
  const all = new Float64Array(sorted.reduce((n, h) => n + h.length, 0));
  let at = 0;
  for (const h of sorted) {
    all.set(h, at);
    at += h.length;
  }
  all.sort();
  const pooled: Cases | undefined =
    all.length === 0 ? undefined : { dots: dotValues(all), half: nearest(all, 50) ?? 0 };
  const slowTenth = each(h => nearest(h, 90));
  const within = target === undefined ? undefined : each(h => h.filter(x => x <= target).length / h.length);
  const working = over(runs.map(cases => nearest(Array.from(Float64Array.from(workShares(cases)).sort()), 50)));
  return {
    count: always(sorted.map(h => h.length)),
    ...(typical ? { typical } : {}),
    ...(pooled ? { cases: pooled } : {}),
    ...(slowTenth ? { slowTenth } : {}),
    ...(within ? { within } : {}),
    ...(working ? { working } : {}),
  };
}

const unique = (lists: readonly (readonly string[])[]): string[] => [...new Set(lists.flat())];
const ended = (c: CaseResult): boolean => c.hours !== undefined;
// the mean of the hours the cases of a run waited for `person`; with `inLine` only those from when they could have begun, with
// `day` only those before, added up in the order the cases come, with no list made of them
function meanWait(r: SimResult, person: string, part: 'all' | 'inLine' | 'day' = 'all'): number | undefined {
  let sum = 0;
  let n = 0;
  for (const c of r.cases) {
    const waited = c.waited[person];
    if (waited === undefined) continue;
    const closed = c.closed?.[person] ?? 0;
    if (part === 'day') sum += closed;
    else sum += part === 'inLine' ? waited - closed : waited;
    n++;
  }
  return n === 0 ? undefined : sum / n;
}

function cutOf(results: readonly SimResult[]): Over['cut'] {
  const at = new Map<string, number>();
  let [all, cut] = [0, 0];
  const counts = results.map(r => {
    let n = 0;
    for (const c of r.cases)
      if (c.cut) {
        n++;
        at.set(c.cut.step, (at.get(c.cut.step) ?? 0) + 1);
      }
    all += r.cases.length;
    cut += n;
    return n;
  });
  // the first step met wins a tie, so the same runs always name the same step
  let most: { step: string; n: number } | undefined;
  for (const [step, n] of at) if (most === undefined || n > most.n) most = { step, n };
  return {
    count: always(counts),
    runs: counts.filter(n => n > 0).length,
    share: all === 0 ? 0 : cut / all,
    ...(most ? { step: most.step } : {}),
  };
}

/** What `results`, the results of many runs, say together, with the time a case should take at most when there is one; none
 *  when there are no runs. */
export function overRuns(results: readonly SimResult[], target?: Hours): Over | undefined {
  if (results.length === 0) return undefined;
  const finished = (r: SimResult, end?: string) =>
    r.cases.filter(c => c.end !== undefined && c.hours !== undefined && (end === undefined || c.end === end));
  const typicals = results.map(r =>
    nearest(
      finished(r)
        .map(c => c.hours ?? 0)
        .toSorted((a, b) => a - b),
      50,
    ),
  );
  const middle = nearest(byValue(typicals.flatMap((value, run) => (value === undefined ? [] : [{ value, run }]))), 50);
  return {
    runs: results.length,
    made: always(results.map(r => r.cases.length + (r.leftOut?.length ?? 0))),
    counted: always(results.map(r => r.cases.length)),
    finished: timesOf(
      results.map(r => finished(r)),
      target,
    ),
    ends: unique(results.map(r => r.ends)).map(end => ({
      end,
      times: timesOf(
        results.map(r => finished(r, end)),
        target,
      ),
    })),
    rules: unique(results.map(r => r.rules)).map(rule => {
      const share = over(
        results.map(r => {
          const done = r.cases.filter(ended);
          return done.length === 0 ? undefined : done.filter(c => c.broke.includes(rule)).length / done.length;
        }),
      );
      return { rule, ...(share ? { share } : {}) };
    }),
    open: always(results.map(r => r.cases.filter(c => !ended(c)).length)),
    cut: cutOf(results),
    ...(middle ? { middleRun: middle.run } : {}),
    people: unique(results.map(r => r.queues.map(q => q.person))).map(person => {
      const queues = results.map(r => r.queues.find(q => q.person === person));
      const wait = over(results.map(r => meanWait(r, person)));
      const inLine = over(results.map(r => meanWait(r, person, 'inLine')));
      const day = over(results.map(r => meanWait(r, person, 'day')));
      const growing = queues.filter(q => q !== undefined && q.reachedPerWeek > q.canTakePerWeek).length;
      const busy = over(queues.map(q => q?.busy));
      return {
        person,
        ...(wait ? { wait } : {}),
        ...(inLine ? { inLine } : {}),
        ...(day ? { day } : {}),
        ...(busy ? { busy } : {}),
        waitingAtLast: always(queues.map(q => q?.waitingAtLast ?? 0)),
        growing: inMostRuns(growing, results.length),
      };
    }),
  };
}
