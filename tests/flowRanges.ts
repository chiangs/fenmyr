// A step's time in a simulation varies from one visit to the next (src/kit/process/engine/timeRange.ts): each visit of a made
// case draws its time from a lognormal whose median is the step's `takes`, split there so that its 10th and 90th percentiles
// are the ends of the step's `takesRange` even when they are skewed around it, or for a single figure a coefficient of
// variation of 0.5. A range that is even around `takes`, and a single figure, draw the same times as one lognormal did. A time is never below 0, a step that takes 0
// and a wait of no work stay 0, a visit's work keeps its share of the time, and a case run alone or with its own time for a
// step takes that time. A draw has a new name in luck.ts, so a change that leaves a step alone draws the same time for it on
// both sides of a pair. flow.json reads a range, refuses a wrong one, and a step with a key it doesn't know reads as before,
// which is how a kit older than ranges reads a newer flow. In Node, with no app.
import assert from 'node:assert';
import type { Case, Flow, Step } from '../src/kit/process/engine/flow.ts';
import { draw } from '../src/kit/process/engine/luck.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { simulateCases } from '../src/kit/process/engine/simulate.ts';
import {
  DEFAULT_SIGMA,
  evenly,
  normalAt,
  ratioOf,
  sigmaOf,
  timeAt,
  visited,
  Z90,
} from '../src/kit/process/engine/timeRange.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

const KASE: Case = { id: 'made-1', name: 'Case 1', values: {}, choices: {}, takes: {}, cards: [] };
const step = (patch: Partial<Step> = {}): Step => ({
  id: 'fix',
  name: 'Fix it',
  by: 'p',
  uses: [],
  days: [],
  takes: 10,
  join: false,
  sets: {},
  cards: [],
  ...patch,
});
// the times of `n` visits, one for each case of run 1
const visits = (s: Step, n = 20000): number[] =>
  Array.from({ length: n }, (_, i) => visited(s, { ...KASE, id: `made-${i + 1}` }, 1, { run: 1, n: i + 1 }).takes);
const at = (sorted: number[], p: number): number => sorted[Math.floor(p * sorted.length)] ?? Number.NaN;
const near = (got: number, want: number, within: number, what: string) =>
  assert.ok(Math.abs(got - want) <= within * want, `${what}: ${got} is within ${within * 100}% of ${want}`);

await c.check('a range’s ends are the 10th and the 90th percentile of the visits, and takes the middle', () => {
  assert.ok(
    Math.abs(normalAt(0.9) - Z90) < 1e-8 &&
      Math.abs(normalAt(0.5)) < 1e-9 &&
      Math.abs(normalAt(0.975) - 1.959964) < 1e-6,
  );
  const typical = Math.sqrt(48 * 120);
  const s = step({ takes: typical, takesRange: { from: 48, to: 120, cards: ['n1'] } });
  near(timeAt(s.takes, sigmaOf(s), 0.1), 48, 1e-6, 'the 10th percentile');
  near(timeAt(s.takes, sigmaOf(s), 0.9), 120, 1e-6, 'the 90th percentile');
  const sorted = visits(s).toSorted((a, b) => a - b);
  near(at(sorted, 0.1), 48, 0.03, 'the quickest tenth of 20,000 visits');
  near(at(sorted, 0.5), typical, 0.03, 'the middle visit');
  near(at(sorted, 0.9), 120, 0.03, 'the slowest tenth');
  assert.ok((sorted.at(-1) ?? 0) - typical > typical - (sorted[0] ?? 0), 'it leans to the right');
});

// how far the `p`th of 10,000 draws can stray by luck alone, as a share of its value: four standard errors of a sample
// quantile, on the side of the median whose σ is `sigma`
const stray = (p: number, sigma: number): number =>
  Math.expm1(
    (4 * sigma * Math.sqrt((p * (1 - p)) / 10000)) / (Math.exp(-(normalAt(p) ** 2) / 2) / Math.sqrt(2 * Math.PI)),
  );

await c.check('a range skewed around takes keeps both its ends: usually 2 hours, 8 in 10 between 1.5 and 6', () => {
  const s = step({ takes: 2, takesRange: { from: 1.5, to: 6, cards: ['n1'] } });
  const { below, above } = sigmaOf(s);
  near(below, Math.log(2 / 1.5) / Z90, 1e-12, 'the σ below takes');
  near(above, Math.log(6 / 2) / Z90, 1e-12, 'the σ above it');
  near(timeAt(2, sigmaOf(s), 0.1), 1.5, 1e-6, 'the 10th percentile');
  near(timeAt(2, sigmaOf(s), 0.5), 2, 1e-6, 'the median');
  near(timeAt(2, sigmaOf(s), 0.9), 6, 1e-6, 'the 90th percentile');
  // one lognormal with the ends' ratio would draw about 1 to 4 hours
  const sorted = visits(s, 10000).toSorted((a, b) => a - b);
  near(at(sorted, 0.1), 1.5, stray(0.1, below), 'the quickest tenth of 10,000 visits');
  near(at(sorted, 0.5), 2, stray(0.5, above), 'the middle visit');
  near(at(sorted, 0.9), 6, stray(0.9, above), 'the slowest tenth');
  // an end on the wrong side of takes, which a flow.json can hold, gives that side no spread
  assert.deepEqual(sigmaOf(step({ takes: 1, takesRange: { from: 1.5, to: 6, cards: [] } })).below, 0);
  assert.ok(
    visits(step({ takes: 1, takesRange: { from: 1.5, to: 6, cards: [] } }), 200).every(t => t >= 1),
    'never quicker than takes',
  );
});

await c.check('a single figure and a range even around takes draw the same times as one lognormal did', () => {
  // the draw before the split: one σ from the ratio of the ends, the same each side, held at 1 in 1000
  const before = (s: Step, n: number): number => {
    const r = s.takesRange;
    const sigma = r ? Math.log(r.to / r.from) / (2 * Z90) : DEFAULT_SIGMA;
    const u = Math.min(0.999, Math.max(0.001, draw(1, n, `takes:${s.id}:1`)));
    return Math.round(s.takes * Math.exp(sigma * normalAt(u)) * 1e6) / 1e6;
  };
  for (const s of [
    step({ takes: 2 }),
    step({ takes: 72 }),
    step({ takes: 2, takesRange: { from: 1, to: 4, cards: [] } }),
    step({ takes: Math.sqrt(48 * 120), takesRange: { from: 48, to: 120, cards: [] } }),
    step({ takes: 10, takesRange: { from: 10 / 1.7, to: 17, cards: [] } }),
  ]) {
    const now = visits(s, 20000);
    const was = now.map((_, i) => before(s, i + 1));
    assert.deepStrictEqual(now, was, `${s.takes} hours, ${JSON.stringify(s.takesRange ?? 'no range')}`);
  }
});

await c.check('a time is never below 0, a step that takes 0 takes 0, and a wait stays a wait', () => {
  for (const u of [0, 1e-12, 0.001, 0.5, 0.999, 1 - 2 ** -53]) {
    const t = timeAt(10, evenly(2), u);
    assert.ok(Number.isFinite(t) && t > 0, `${t} at luck ${u}`);
  }
  const even = evenly(DEFAULT_SIGMA);
  assert.equal(timeAt(10, even, 0), timeAt(10, even, 0.001), 'the tail is held at 1 in 1000');
  // each side of a skewed range is held at its own 1 in 1000
  const skewed = { below: 0.2, above: 0.9 };
  const z = normalAt(0.999);
  assert.equal(timeAt(10, skewed, 0), timeAt(10, skewed, 0.001));
  assert.equal(timeAt(10, skewed, 1e-9), 10 * Math.exp(-0.2 * z), 'the quick side, with its σ');
  assert.equal(timeAt(10, skewed, 1), timeAt(10, skewed, 0.999));
  assert.equal(timeAt(10, skewed, 1 - 1e-9), 10 * Math.exp(0.9 * z), 'the slow side, with its σ');
  assert.ok(
    visits(step({ takes: 0 }), 50).every(t => t === 0),
    'a step that takes no time',
  );
  const wait = step({ takes: 48, work: 0 });
  for (let n = 1; n <= 50; n++) assert.equal(visited(wait, KASE, 1, { run: 0, n }).work, 0, 'no work');
  const fixed = step({ takes: 6, takesRange: { from: 6, to: 6, cards: ['n1'] } });
  assert.ok(
    visits(fixed, 50).every(t => t === 6),
    'a range of one time is that time',
  );
});

await c.check('a single figure varies a little around it, and the spread is a coefficient of variation of 0.5', () => {
  const s = step({ takes: 2 });
  assert.deepEqual(sigmaOf(s), evenly(DEFAULT_SIGMA));
  const sorted = visits(s, 40000).toSorted((a, b) => a - b);
  near(at(sorted, 0.5), 2, 0.02, 'the middle visit is its time');
  near(at(sorted, 0.1), 2 * Math.exp(-Z90 * DEFAULT_SIGMA), 0.03, 'the quickest tenth');
  near(at(sorted, 0.9), 2 * Math.exp(Z90 * DEFAULT_SIGMA), 0.03, 'the slowest tenth');
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  const sd = Math.sqrt(sorted.reduce((a, b) => a + (b - mean) ** 2, 0) / sorted.length);
  near(sd / mean, 0.5, 0.06, 'the coefficient of variation');
  near(ratioOf(evenly(DEFAULT_SIGMA)), 3.356, 0.001, 'the slowest of 8 in 10 over the quickest');
});

await c.check('a visit’s work keeps its share of the time drawn', () => {
  const s = step({ takes: 10, work: 4 });
  for (let n = 1; n <= 200; n++) {
    const v = visited(s, KASE, 1, { run: 2, n });
    assert.ok(Math.abs((v.work ?? 0) / v.takes - 0.4) < 1e-5, `${v.work} of ${v.takes}`);
  }
  const all = visited(step({ takes: 3, work: 3 }), KASE, 1, { run: 2, n: 9 });
  assert.equal(all.work, all.takes, 'work that is all of the time is all of the time drawn');
});

// the fixer is a system, who works every hour, so that a step takes the time it is given on the clock and not as a person's short
// step does, in their hours (tests/shortStepHours.ts)
const FLOW: Flow = readFlow({
  v: 1,
  name: 'Fixes',
  people: [{ id: 'p', name: 'Fixer', role: 'Fixer', system: true }],
  steps: [
    { id: 'look', name: 'Look at it', by: 'p', takes: 4 },
    { id: 'fix', name: 'Fix it', by: 'p', takes: 10 },
  ],
  moves: [
    { id: 'm1', from: 'look', to: 'fix' },
    { id: 'm2', from: 'fix', to: 'done' },
  ],
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'One', values: {}, choices: {}, takes: {} }],
  volume: { perWeek: 20, weeks: 2, cards: [] },
});

// how long each visit to `id` took in the case at place `i` of run `run`, from its start to its finish
function took(flow: Flow, run: number, i: number, id: string): number[] {
  const events = simulateCases(flow, madeCases(flow, run), undefined, i).events ?? [];
  const starts = events.flatMap(e => (e.kind === 'start' && e.step === id ? [e.at] : []));
  const ends = events.flatMap(e => (e.kind === 'finish' && e.step === id ? [e.at] : []));
  return starts.map((s, k) => Math.round(((ends[k] ?? s) - s) * 1e6) / 1e6);
}

await c.check('a case run alone, and one with its own time for a step, takes the time it is given', () => {
  assert.equal(runCase(FLOW, FLOW.cases[0] ?? KASE).hours, 14, 'Walk through and Time take each step’s time');
  const own = { at: 0, kase: { ...KASE, takes: { fix: 7 } }, luck: { run: 0, n: 1 } };
  const events = simulateCases(FLOW, [own], 1, 0).events ?? [];
  const fix = events.flatMap(e => ((e.kind === 'start' || e.kind === 'finish') && e.step === 'fix' ? [e.at] : []));
  assert.equal((fix[1] ?? 0) - (fix[0] ?? 0), 7, 'its own time, not a draw');
  const made = madeCases(FLOW, 0)[0];
  assert.ok(made?.luck, 'a made case has luck');
  const { luck: _, ...byHand } = made;
  const plain = simulateCases(FLOW, [byHand], 1, 0).events ?? [];
  assert.equal(plain.at(-1)?.at, byHand.at + 14, 'one made by hand with no luck takes each step’s time');
});

await c.check('a change that leaves a step alone draws the same time for it on both sides of a pair', () => {
  const faster: Flow = { ...FLOW, steps: FLOW.steps.map(s => (s.id === 'look' ? { ...s, takes: 1 } : s)) };
  for (const run of [0, 3])
    for (const i of [0, 5, 17]) {
      const [now, then] = [took(FLOW, run, i, 'fix'), took(faster, run, i, 'fix')];
      assert.deepEqual(then, now, `the fix of case ${i} of run ${run}`);
      assert.notDeepEqual(took(FLOW, run, i, 'look'), took(faster, run, i, 'look'));
      // the step the change touches takes the same luck through its new time, a quarter of the old
      const [was, is] = [took(FLOW, run, i, 'look')[0] ?? 0, took(faster, run, i, 'look')[0] ?? 0];
      assert.ok(Math.abs(is * 4 - was) < 1e-5, `${is} is a quarter of ${was}`);
    }
  const times = Array.from({ length: 20 }, (_, i) => took(FLOW, 0, i, 'fix')[0]);
  assert.ok(new Set(times).size > 15, 'and the cases of a run differ');
});

await c.check('flow.json reads a range, refuses a wrong one, and reads a key it doesn’t know as before', () => {
  const raw = (patch: Record<string, unknown>) => ({
    v: 1,
    name: 'Fixes',
    people: [{ id: 'p', name: 'Fixer', role: 'Fixer' }],
    steps: [{ id: 'fix', name: 'Fix it', by: 'p', takes: 76, ...patch }],
    ends: [],
    moves: [],
  });
  const range = { from: 48, to: 120, cards: ['n1'] };
  assert.deepEqual(readFlow(raw({ takesRange: range })).steps[0]?.takesRange, range);
  const asked = readFlow(raw({ takesRange: { from: 48, to: 120, cards: [], source: 'request' } })).steps[0];
  assert.deepEqual(asked?.takesRange, { from: 48, to: 120, cards: [], source: 'request' });
  for (const wrong of [{ from: 0, to: 5 }, { from: 5, to: 2 }, { from: '2', to: 5 }, 48, { to: 5 }]) {
    const p = parseFlow(raw({ takesRange: wrong }));
    assert.ok(p.kind === 'bad' && p.errors.some(e => e.includes('takesRange')), JSON.stringify(wrong));
  }
  assert.deepEqual(
    readFlow(raw({ takesSpread: { from: 1, to: 2 } })),
    readFlow(raw({})),
    'an unknown key is passed over',
  );
});

c.done();
