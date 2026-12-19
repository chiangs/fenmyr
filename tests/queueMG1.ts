// The engine against queueing theory when a step's time varies (src/kit/process/engine/timeRange.ts), with no app: one role of
// one person, cases arriving as a Poisson process and each visit's time drawn from the step's lognormal, which is an M/G/1
// queue. The mean wait in the queue must match Pollaczek–Khinchine, Wq = λ·E[S²] / (2(1−ρ)), and with the range closed to one
// time, the M/D/1 wait λ·S² / (2(1−ρ)), which a fixed time gives and a varying one must not. The lognormal can't be made
// exponential, so M/M/1 is not tried here. The cases come in through the same arrivals as a run's (engine/arrivals.ts), with
// every hour of the week open, as tests/queueTheory.ts has them, and the desk works round the clock, so the queue is tested
// and not the clock a person works by. E[S] and E[S²] are worked out from the distribution the
// engine draws from, its tails held at 1 in 1000. Each figure is the mean of 20 runs of about 4000 cases, the first 400 of
// each left out as the line fills, and it must be within 3 standard errors of those 20 runs’ means, which is what luck alone
// could move it by, and within 10% of the formula.
import assert from 'node:assert';
import { arrivals } from '../src/kit/process/engine/arrivals.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import type { Made } from '../src/kit/process/engine/madeCases.ts';
import { simulateCases } from '../src/kit/process/engine/simulate.ts';
import { type Sigmas, sigmaOf, timeAt } from '../src/kit/process/engine/timeRange.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

const RUNS = 20;
const CASES = 4000;
const FILLING = 400;
const WEEK = 168;
const ALL_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// one person serving every case in one step that takes a median of `takes` hours, varying as `range` says
const desk = (takes: number, range: { from: number; to: number }): Flow =>
  readFlow({
    v: 1,
    name: 'Desk',
    people: [
      {
        id: 'desk',
        name: 'Desk',
        role: 'Desk',
        people: { count: 1, cards: ['p'] },
        hours: { from: 0, to: 24, cards: ['h'] },
      },
    ],
    steps: [{ id: 'serve', name: 'Serve', by: 'desk', takes, days: ALL_DAYS, takesRange: { ...range, cards: ['r'] } }],
    moves: [{ id: 'm', from: 'serve', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });

// E[S] and E[S²] of the time the engine draws, by the midpoint rule over its luck
function moments(takes: number, sigma: Sigmas): { mean: number; square: number } {
  const n = 200000;
  let [mean, square] = [0, 0];
  for (let i = 0; i < n; i++) {
    const s = timeAt(takes, sigma, (i + 0.5) / n);
    mean += s / n;
    square += (s * s) / n;
  }
  return { mean, square };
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

// the mean wait in the queue over runs, and its standard error from the spread of the runs' means
function meanWait(flow: Flow, rate: number): { wait: number; error: number } {
  const means = Array.from({ length: RUNS }, (_, run) => {
    const waits = simulateCases(flow, made(run, rate), 1)
      .cases.slice(FILLING)
      .map(k => k.waited.desk ?? 0);
    return waits.reduce((a, b) => a + b, 0) / waits.length;
  });
  const wait = means.reduce((a, b) => a + b, 0) / RUNS;
  const sd = Math.sqrt(means.reduce((a, b) => a + (b - wait) ** 2, 0) / (RUNS - 1));
  return { wait, error: sd / Math.sqrt(RUNS) };
}

for (const [rho, ratio] of [
  [0.6, 8.4],
  [0.75, 3.36],
] as const) {
  await c.check(`at ${rho * 100}% busy, the mean wait is Pollaczek–Khinchine’s, and not a fixed time’s`, () => {
    // the median that makes E[S] about an hour, and a range whose ends are `ratio` apart around it
    const from = 1 / Math.sqrt(ratio);
    const flow = desk(1, { from, to: from * ratio });
    const sigma = sigmaOf(flow.steps[0] ?? assert.fail('no step'));
    const { mean, square } = moments(1, sigma);
    const rate = rho / mean;
    const want = (rate * square) / (2 * (1 - rho));
    const fixed = (rate * mean * mean) / (2 * (1 - rho));
    const got = meanWait(flow, rate);
    const off = Math.abs(got.wait - want);
    const say = `waited ${got.wait.toFixed(3)} h ± ${got.error.toFixed(3)}, P–K ${want.toFixed(3)} h, fixed ${fixed.toFixed(3)} h`;
    assert.ok(off <= 3 * got.error && off <= 0.1 * want, say);
    assert.ok(Math.abs(got.wait - fixed) > 6 * got.error, `a fixed time’s wait is far off: ${say}`);
    // the same step closed to its mean is M/D/1
    const closed = meanWait(desk(mean, { from: mean, to: mean }), rate);
    const offD = Math.abs(closed.wait - fixed);
    assert.ok(
      offD <= 3 * closed.error && offD <= 0.1 * fixed,
      `fixed: ${closed.wait.toFixed(3)} h, M/D/1 ${fixed.toFixed(3)} h`,
    );
  });
}

c.done();
