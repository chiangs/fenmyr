// A role of several people against queueing theory, with no app (src/kit/process/engine/queues.ts, a role's `people`): cases
// arriving as a Poisson process round the clock at one desk of c people, each visit's time drawn from a lognormal whose
// coefficient of variation is 1. It holds the engine two ways. Case by case, to a first-come-first-served queue of c people
// written in this file, fed the same arrivals and the very times the engine draws, so a wait that differs by a millionth of an
// hour names the case. In the mean, to Erlang C, the wait of c people when the work is exponential, scaled by (1 + CV²)/2 for
// work that varies less or more (Lee and Longton, 1959); with one person it is Pollaczek–Khinchine, which at CV 1 is
// ρ/(1−ρ)·τ, the M/M/1 wait a process's queueing box asks for. E[S] and the CV are worked out from the distribution the
// engine draws from, its tails held at 1 in 1000 (tests/queueMG1.ts has the one person with a range). Each mean is of 20 runs
// of about 4000 cases, the first 400 left out as the line fills, and must be within 3 standard errors of those runs' means,
// which is what luck alone could move it by, and within 10% of the formula.
import assert from 'node:assert';
import { arrivals } from '../src/kit/process/engine/arrivals.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import type { Made } from '../src/kit/process/engine/madeCases.ts';
import { simulateCases } from '../src/kit/process/engine/simulate.ts';
import { type Sigmas, sigmaOf, timeAt, visited, Z90 } from '../src/kit/process/engine/timeRange.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

const RUNS = 20;
const CASES = 4000;
const FILLING = 400;
const WEEK = 168;
const ALL_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
// the median of a visit, an hour
const TAKES = 1;
// a lognormal with a CV of 1 has σ = √ln 2, and the range from its 10th to its 90th percentile is the median times e^(∓Z90·σ)
const SPREAD = Math.sqrt(Math.log(2));

// `people` of them serving every case in one step round the clock
const desk = (people: number): Flow =>
  readFlow({
    v: 1,
    name: 'Desk',
    people: [
      {
        id: 'desk',
        name: 'Desk',
        role: 'Desk',
        people: { count: people, cards: ['p'] },
        hours: { from: 0, to: 24, cards: ['h'] },
      },
    ],
    steps: [
      {
        id: 'serve',
        name: 'Serve',
        by: 'desk',
        takes: TAKES,
        days: ALL_DAYS,
        takesRange: { from: TAKES * Math.exp(-Z90 * SPREAD), to: TAKES * Math.exp(Z90 * SPREAD), cards: ['r'] },
      },
    ],
    moves: [{ id: 'm', from: 'serve', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });

// the mean and the squared coefficient of variation of the time the engine draws, by the midpoint rule over its luck
function moments(sigma: Sigmas): { mean: number; cv2: number } {
  const n = 200000;
  let [mean, square] = [0, 0];
  for (let i = 0; i < n; i++) {
    const s = timeAt(TAKES, sigma, (i + 0.5) / n);
    mean += s / n;
    square += (s * s) / n;
  }
  return { mean, cv2: square / (mean * mean) - 1 };
}

// about CASES cases coming in at `rate` an hour as a Poisson process, round the clock, each with the luck of run `run`
function made(run: number, rate: number): Made[] {
  const perWeek = rate * WEEK;
  const rates = Array.from({ length: Math.ceil(CASES / perWeek) }, () => perWeek);
  return arrivals(rates, run, { from: 0, hours: WEEK }).map((at, i) => {
    const n = i + 1;
    return {
      at,
      kase: { id: `made-${n}`, name: `Case ${n}`, values: {}, choices: {}, takes: {}, cards: [] },
      luck: { run, n },
    };
  });
}

// how long each case waits in a first-come-first-served queue of `people`: the one of them free longest takes the next
function fifo(at: number[], times: number[], people: number): number[] {
  const free = Array.from({ length: people }, () => Number.NEGATIVE_INFINITY);
  return at.map((a, k) => {
    let i = 0;
    for (let j = 1; j < people; j++) if ((free[j] ?? 0) < (free[i] ?? 0)) i = j;
    const begin = Math.max(a, free[i] ?? 0);
    // the engine keeps its hours to the millionth
    free[i] = Math.round((begin + (times[k] ?? 0)) * 1e6) / 1e6;
    return begin - a;
  });
}

// the chance that a case has to wait, of `people` offered `load` hours of work an hour, with exponential work
function erlangC(people: number, load: number): number {
  let [term, sum] = [1, 1];
  for (let k = 1; k < people; k++) {
    term *= load / k;
    sum += term;
  }
  const top = ((term * load) / people) * (people / (people - load));
  return top / (sum + top);
}

const named = (people: number): string => `${people} ${people === 1 ? 'person' : 'people'}`;

// the size of each desk the checks try, and how busy its people are
const DESKS = [
  [1, 0.75],
  [2, 0.8],
  [3, 0.85],
  [5, 0.85],
] as const;

for (const [people, rho] of DESKS.filter(([n]) => n > 1)) {
  await c.check(
    `with ${named(people)} at ${rho * 100}% busy, each case waits what a first-come-first-served queue says`,
    () => {
      const flow = desk(people);
      const step = flow.steps[0] ?? assert.fail('no step');
      const rate = (rho * people) / moments(sigmaOf(step)).mean;
      let largest = 0;
      let longest = 0;
      for (let run = 0; run < RUNS; run++) {
        const cases = made(run, rate);
        const times = cases.map(m => visited(step, m.kase, 1, m.luck).takes);
        const waits = simulateCases(flow, cases, 1).cases.map(k => k.waited.desk ?? 0);
        const mine = fifo(
          cases.map(m => m.at),
          times,
          people,
        );
        assert.strictEqual(waits.length, mine.length, `run ${run} has ${waits.length} cases, the queue ${mine.length}`);
        waits.forEach((w, i) => {
          largest = Math.max(largest, Math.abs(w - (mine[i] ?? 0)));
        });
        longest = Math.max(longest, ...mine);
      }
      assert.ok(largest < 1e-6, `a case's wait differs from the queue's by ${largest} h`);
      // two that never waited would agree, so the queue itself must have formed
      assert.ok(longest > 1, `the cases did not queue: the longest wait was ${longest} h`);
    },
  );
}

for (const [people, rho] of DESKS) {
  await c.check(
    `with ${named(people)} at ${rho * 100}% busy, the mean wait is Erlang C's, scaled for how the work varies`,
    () => {
      const flow = desk(people);
      const { mean, cv2 } = moments(sigmaOf(flow.steps[0] ?? assert.fail('no step')));
      const rate = (rho * people) / mean;
      const load = rate * mean;
      const want = (((erlangC(people, load) * mean) / (people - load)) * (1 + cv2)) / 2;
      const means = Array.from({ length: RUNS }, (_, run) => {
        const waits = simulateCases(flow, made(run, rate), 1)
          .cases.slice(FILLING)
          .map(k => k.waited.desk ?? 0);
        return waits.reduce((a, b) => a + b, 0) / waits.length;
      });
      const got = means.reduce((a, b) => a + b, 0) / RUNS;
      const error = Math.sqrt(means.reduce((a, b) => a + (b - got) ** 2, 0) / (RUNS - 1) / RUNS);
      const off = Math.abs(got - want);
      const say = `waited ${got.toFixed(3)} h ± ${error.toFixed(3)}, Erlang C scaled ${want.toFixed(3)} h`;
      assert.ok(off <= 3 * error && off <= 0.1 * want, say);
    },
  );
}

c.done();
