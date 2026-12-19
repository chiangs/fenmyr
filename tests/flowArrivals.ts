// When a simulation's cases come in: a Poisson process at the volume's rate. Over many weeks of many runs the count in a week
// has a mean and a variance both near the rate, as a Poisson count does (an exact count each week has none); the gaps between
// cases, in the hours cases come in, spread as an exponential does, with as many standard deviations as means; a busy period
// brings its own rate in its weeks and no other; and two flows that differ in anything but the volume meet the same cases at
// the same hours in each run, as a change set against the process as it is needs. The draws are a pure function of the run,
// so each figure is the same every time, and each tolerance is some 4 standard errors of the figure from these many weeks. No
// app runs.
import assert from 'node:assert';
import { arrivals, expectedCases } from '../src/kit/process/engine/arrivals.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { simulate } from '../src/kit/process/engine/simulate.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { type Raw, sim } from './support/simFlow.ts';
import { personOf, pilotsRaw } from './support/simPilots.ts';

const c = checks();

const WEEK = 168;
const OPEN = 111;
const RUNS = 200;
const flowOf = (volume: Raw): Flow => readFlow(sim({ volume }));
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const variance = (xs: readonly number[]) => {
  const m = mean(xs);
  return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
};
const near = (got: number, want: number, within: number, what: string) =>
  assert.ok(Math.abs(got - want) <= within, `${what} is ${got}, not within ${within} of ${want}`);
// how many cases came in in each week of each run
const weekCounts = (flow: Flow, weeks: number): number[][] =>
  Array.from({ length: RUNS }, (_, run) => {
    const counts = Array.from({ length: weeks }, () => 0);
    for (const m of madeCases(flow, run)) counts[Math.floor(m.at / WEEK)] = (counts[Math.floor(m.at / WEEK)] ?? 0) + 1;
    return counts;
  });

await c.check('the count in a week has a mean and a variance near the rate, as a Poisson count does', () => {
  // 200 runs of 52 weeks are 10,400 weeks: at 5 a week the mean's standard error is √(5/10400) ≈ 0.022 and the variance's
  // √((2·5² + 5)/10400) ≈ 0.073
  const counts = weekCounts(flowOf({ perWeek: 5, weeks: 52 }), 52).flat();
  near(mean(counts), 5, 0.1, 'the mean count in a week');
  near(variance(counts), 5, 0.3, 'the variance of the count in a week');
  const totals = Array.from({ length: RUNS }, (_, run) => madeCases(flowOf({ perWeek: 5, weeks: 52 }), run).length);
  assert.ok(
    new Set(totals).size > 20,
    `a run makes a varying number of cases: ${new Set(totals).size} different counts`,
  );
  // a run's count is Poisson with mean 260, so its standard deviation is √260 ≈ 16 and the mean of 200 is within 1.1
  near(mean(totals), 260, 4.5, 'the mean count of a run');
  near(variance(totals) / 260, 1, 0.4, 'the variance of a run’s count over its mean');
});

await c.check('the gaps between cases, in the hours they come in, spread as an exponential does', () => {
  // at 3 a week the mean gap is 37 of the 111 hours a week they come in, which is to the quarter hour within 1%
  const gaps: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const open = madeCases(flowOf({ perWeek: 3, weeks: 52 }), run).map(
      m => Math.floor(m.at / WEEK) * OPEN + (m.at % WEEK),
    );
    for (let i = 1; i < open.length; i++) gaps.push((open[i] ?? 0) - (open[i - 1] ?? 0));
  }
  const m = mean(gaps);
  // some 31,000 gaps: the mean's standard error is 37/√31000 ≈ 0.21 hours, and that of a share about 0.003
  near(m, OPEN / 3, 1, 'the mean gap in hours');
  near(variance(gaps) / m ** 2, 1, 0.06, 'the variance of the gaps over the square of their mean');
  near(gaps.filter(g => g > m).length / gaps.length, Math.exp(-1), 0.012, 'the share of gaps longer than the mean');
  near(gaps.filter(g => g > 2 * m).length / gaps.length, Math.exp(-2), 0.012, 'the share longer than twice the mean');
});

await c.check('cases come in from Monday 09:00 to the end of Friday, and round the clock when asked to', () => {
  const made = madeCases(flowOf({ perWeek: 20, weeks: 20 }), 1);
  assert.ok(
    made.every(m => m.at % WEEK < OPEN && m.at * 4 === Math.round(m.at * 4)),
    'in working time, on a quarter hour',
  );
  const all = Array.from({ length: 50 }, (_, run) => arrivals([20, 20, 20, 20], run, { from: 0, hours: WEEK })).flat();
  near(all.filter(at => at % WEEK >= OPEN).length / all.length, 57 / WEEK, 0.03, 'the share at the weekend');
});

await c.check('a busy period brings its own rate in its weeks, and the weeks around it keep theirs', () => {
  const busy = { perWeek: 4, weeks: 20, busy: [{ fromWeek: 6, toWeek: 10, perWeek: 12, cards: ['busy'] }] };
  const flow = flowOf(busy);
  assert.equal(expectedCases(busy), 4 * 15 + 12 * 5);
  const counts = weekCounts(flow, 20);
  const inWeeks = (from: number, to: number) => mean(counts.flatMap(run => run.slice(from - 1, to)));
  // 1,000 busy weeks at 12: a standard error of √(12/1000) ≈ 0.11; 3,000 others at 4, one of 0.04
  near(inWeeks(6, 10), 12, 0.45, 'the mean count in the busy weeks');
  near(mean([...counts.flatMap(r => r.slice(0, 5)), ...counts.flatMap(r => r.slice(10))]), 4, 0.15, 'in the others');
  const quiet = weekCounts(flowOf({ perWeek: 4, weeks: 8, busy: [{ fromWeek: 3, toWeek: 4, perWeek: 0 }] }), 8);
  assert.equal(mean(quiet.flatMap(run => run.slice(2, 4))), 0, 'none in weeks that take none');
  // the cases before the busy period come in as they did without it, so a run cut short is the same cases
  const before = madeCases(flowOf({ perWeek: 4, weeks: 20 }), 3).filter(m => m.at < 5 * WEEK);
  assert.deepEqual(
    madeCases(flow, 3).filter(m => m.at < 5 * WEEK),
    before,
  );
});

await c.check(
  'the same run of two flows that differ in anything but the volume meets the same cases at the same hours',
  () => {
    const pilots = readFlow(pilotsRaw());
    const raw = pilotsRaw();
    personOf(raw, 'legal').handles = { cases: 6, per: 'week', cards: ['legal-load'] };
    const changed = readFlow(raw);
    for (const run of [0, 1, 2]) {
      const [a, b] = [simulate(pilots, run), simulate(changed, run)];
      assert.deepEqual(
        b.cases.map(k => [k.name, k.start]),
        a.cases.map(k => [k.name, k.start]),
        `run ${run}: the same cases at the same hours`,
      );
    }
    const [one, two] = [madeCases(pilots, 1), madeCases(pilots, 2)];
    assert.notDeepEqual(
      one.map(m => m.at),
      two.map(m => m.at),
      'two runs differ',
    );
  },
);

c.done();
