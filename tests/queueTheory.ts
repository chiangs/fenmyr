// The engine against queueing theory: one role of one person, cases coming in as a Poisson process and fixed work (M/D/1).
// The mean wait in the queue is then the Pollaczek–Khinchine one, Wq = ρ·S / (2(1 − ρ)), for a load ρ = λ·S of cases coming
// in at λ an hour with S hours of work each, and it is checked at three loads.
//
// The formula is for a queue open round the clock, so here the role works every day (its step names all seven) at every
// hour (its hours are 0 to 24, where a person works 09:00 to 17:00 when nobody says), and the cases
// come in round the clock, through the same arrivals as a run's (engine/arrivals.ts) with every hour of the week open, where
// a flow's cases come in only in its office day unless its volume says any hour. The formula is also for a queue that has run a long
// time: each run starts empty, which shortens the first waits, so the cases that come in in the first 8 weeks are left out
// (at the highest load the queue forgets how it started in some 5 weeks; leaving out none reads about 1.5% shorter).
//
// The tolerance comes from the runs: each of 200 runs of 104 weeks gives its own mean wait, and the mean of the 200 must be
// within 4 standard errors of their spread of the formula, which is from about 0.9% of it at a load of 0.5 to 1.6% at 0.85.
// That spread is checked too, below 2%, so the tolerance is never so wide that it lets a wrong engine through: arrivals of an
// exact number each week, as before, wait 30% to 54% less. The draws are a pure function of the run, so the figures are the
// same every time. No app runs.
import assert from 'node:assert';
import { ALWAYS, arrivals } from '../src/kit/process/engine/arrivals.ts';
import type { Flow, Hours } from '../src/kit/process/engine/flow.ts';
import type { Made } from '../src/kit/process/engine/madeCases.ts';
import { simulateCases } from '../src/kit/process/engine/simulate.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

const WEEK = 168;
const RUNS = 200;
const WEEKS = 104;
const WARM_UP = 8;
// the hours of work each case brings
const S = 10;
const EVERY_DAY = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** One step done by one person, which takes `S` hours and keeps them busy for all of it, on any day. */
const desk = (): Flow =>
  readFlow({
    v: 1,
    name: 'Desk',
    people: [
      {
        id: 'desk',
        name: 'Desk',
        people: { count: 1, cards: ['desk-size'] },
        hours: { from: 0, to: 24, cards: ['desk-hours'] },
      },
    ],
    fields: [],
    steps: [{ id: 'do', name: 'Do it', by: 'desk', takes: S, work: S, days: EVERY_DAY }],
    ends: [{ id: 'done', name: 'Done' }],
    moves: [{ id: 'do-done', from: 'do', to: 'done' }],
    cases: [],
  });

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** The mean wait in the queue of each run at load `rho`, of the cases that came in after the warm-up. */
function meanWaits(flow: Flow, rho: number): number[] {
  const perWeek = (rho / S) * WEEK;
  const rates = Array.from({ length: WEEKS }, () => perWeek);
  return Array.from({ length: RUNS }, (_, run) => {
    const made = arrivals(rates, run, ALWAYS).map(
      (at, i): Made => ({
        at,
        kase: { id: `made-${i + 1}`, name: `Case ${i + 1}`, values: {}, choices: {}, takes: {}, cards: [] },
      }),
    );
    const r = simulateCases(flow, made, WEEKS);
    assert.ok(
      r.cases.every(k => k.hours !== undefined),
      `run ${run}: every case is done`,
    );
    return mean(r.cases.filter(k => k.start >= WARM_UP * WEEK).map(k => k.waited.desk ?? 0));
  });
}

/** That the mean of the runs' mean waits is within 4 standard errors of `want`, and that those are under 2% of it. */
function matches(runs: readonly number[], want: Hours, what: string) {
  const m = mean(runs);
  const se = Math.sqrt(runs.reduce((a, b) => a + (b - m) ** 2, 0) / (runs.length - 1) / runs.length);
  assert.ok(se < 0.02 * want, `${what}: a standard error of ${se} hours is too wide a test of ${want}`);
  assert.ok(
    Math.abs(m - want) <= 4 * se,
    `${what}: the mean wait is ${m.toFixed(2)} hours, and Pollaczek–Khinchine gives ${want.toFixed(2)} (a standard error of ${se.toFixed(2)})`,
  );
}

await c.check('fixed work: the mean wait is Pollaczek–Khinchine’s at loads of 0.5, 0.7 and 0.85', () => {
  const flow = desk();
  for (const rho of [0.5, 0.7, 0.85]) matches(meanWaits(flow, rho), (rho * S) / (2 * (1 - rho)), `M/D/1 at ${rho}`);
});

c.done();
