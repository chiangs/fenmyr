// The strip of dots Simulate draws for the typical time, with no app: which runs the 20 dots are (the 3rd, 8th, … 98th of 100
// in order, the middle run of each five, as a quantile dotplot takes them), that the middle run falls between the 10th dot
// and the 11th, the words a screen reader gets, the line that says what a dot is and which runs they are, the same in count as
// the words however many runs have a time, said once for strips set side by side when they agree, the scale strips share (from
// 0 to a round number at or past the slowest dot and no further), and where the dots and words go: no dot over another, none
// past either side, the same height for strips set side by side, the middle run's line over the stack it stands in, and the
// numbers at the ends of the scale kept clear of the words under the middle run.
import assert from 'node:assert';
import { overRuns } from '../src/kit/process/engine/overRuns.ts';
import type { CaseResult, SimResult } from '../src/kit/process/engine/simulate.ts';
import {
  type Dots,
  dotsOf,
  dotValues,
  layoutOf,
  scaleOf,
  sharedCaption,
  tallest,
} from '../src/kit/process/views/simDots.ts';
import { defaultEnd, figuresOf, timesFor } from '../src/kit/process/views/simFigures.ts';
import { checks } from './support/checks.ts';
import { pilotsDone } from './support/simPilots.ts';

const c = checks();
const need = <T>(x: T | undefined): T => x ?? assert.fail('nothing worked out');
const WEEK = 168;

// a run whose finished cases took `hours`
const kase = (n: number, hours: number): CaseResult => ({
  n,
  name: `Case ${n}`,
  start: 0,
  end: 'done',
  hours,
  waited: {},
  path: [],
  broke: [],
});
const run = (hours: number[]): SimResult => ({
  weeks: 1,
  ends: ['done'],
  rules: [],
  cases: hours.map((h, i) => kase(i, h)),
  queues: [],
});
// `count` runs whose one case takes the hours `at` gives each, in the order given
const runs = (count: number, at: (i: number) => number | undefined): SimResult[] =>
  Array.from({ length: count }, (_, i) => {
    const h = at(i);
    return run(h === undefined ? [] : [h]);
  });

await c.check('of 100 runs, the dots are the 3rd, 8th, … 98th by typical time, the middle run of each five', () => {
  const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.deepEqual(
    dotValues(sorted),
    Array.from({ length: 20 }, (_, i) => 5 * i + 3),
  );
  assert.deepEqual(dotValues([1, 2, 3]), [1, 2, 3], 'no more runs than dots: one dot each');
  // 40 runs: the (i − ½)/20 quantiles by the nearest rank, 1st, 3rd, 5th … 39th
  assert.deepEqual(
    dotValues(Array.from({ length: 40 }, (_, i) => i + 1)),
    Array.from({ length: 20 }, (_, i) => 2 * i + 1),
  );
});

await c.check('the runs are picked in the order of their typical times, whatever order they ran in', () => {
  // run i's one case takes 100 − i hours, so the quickest run is the last
  const o = need(overRuns(runs(100, i => 100 - i)));
  assert.deepEqual(o.finished.typicals?.slice(0, 3), [1, 2, 3]);
  const dots = need(dotsOf(o.finished, 'hours', 100));
  assert.deepEqual(
    dots.values,
    Array.from({ length: 20 }, (_, i) => 5 * i + 3),
  );
  assert.equal(dots.middle, 50, 'the middle run is the 50th');
  assert.ok((dots.values[9] ?? 0) <= dots.middle && dots.middle < (dots.values[10] ?? 0), 'between the 10th and 11th');
  assert.equal(dots.words, '20 of 100 runs, one dot each: from 3 to 98 hours, half of them within 50 hours.');
});

await c.check('the words say how many runs, from what to what and the middle run, and name no target', () => {
  const o = need(overRuns(runs(100, i => (i + 1) * 2.4)));
  assert.equal(
    need(dotsOf(o.finished, 'days', 100)).words,
    '20 of 100 runs, one dot each: from 0.3 to 9.8 days, half of them within 5 days.',
  );
  // a run with no case finished has no typical time, so the strip is of those that have
  const some = need(overRuns(runs(100, i => (i % 4 === 0 ? undefined : i + 1))));
  assert.match(need(dotsOf(some.finished, 'hours', 100)).words, /^20 of the 75 runs that have a time to give, /);
  const few = need(overRuns(runs(12, i => i + 1)));
  assert.match(need(dotsOf(few.finished, 'hours', 12)).words, /^The 12 runs, one dot each: from 1 to 12 hours/);
  const same = need(overRuns(runs(100, () => 72)));
  assert.equal(need(dotsOf(same.finished, 'days', 100)).words, '20 of 100 runs, one dot each: all 3 days.');
  assert.equal(dotsOf(need(overRuns(runs(5, () => undefined))).finished, 'hours', 5), undefined, 'none to draw');
});

await c.check('a strip says in a line that a dot is one run and which runs they are, as its words count them', () => {
  const made = (hours: SimResult[], runsMade: number) => need(dotsOf(need(overRuns(hours)).finished, 'days', runsMade));
  // [what the runs are, their strip, the start of its words, its line]
  const cases: [string, Dots, RegExp, string][] = [
    [
      'more runs than dots',
      made(
        runs(100, i => (i + 1) * 2.4),
        100,
      ),
      /^20 of 100 runs, /,
      '20 of the 100',
    ],
    [
      'no more than the dots',
      made(
        runs(12, i => i + 1),
        12,
      ),
      /^The 12 runs, /,
      'all 12',
    ],
    [
      'only some have a time',
      made(
        runs(100, i => (i % 4 === 0 ? undefined : i + 1)),
        100,
      ),
      /^20 of the 75 runs that have a time to give, /,
      '20 of the 75 with a time',
    ],
    [
      'few have a time',
      made(
        runs(20, i => (i % 5 === 0 ? undefined : i + 1)),
        20,
      ),
      /^The 16 runs that have a time to give, /,
      'the 16 with a time',
    ],
  ];
  for (const [what, dots, words, which] of cases) {
    assert.match(dots.words, words, `${what}: the words`);
    assert.equal(dots.caption, `Each dot is one run: ${which}, quickest to slowest.`, `${what}: the line`);
    assert.equal(
      dots.values.length,
      Number(which.match(/^(?:all |the )?(\d+)/)?.[1]),
      `${what}: as many dots as it says`,
    );
  }
  const done = pilotsDone();
  const dots = need(need(figuresOf(done, defaultEnd(done))).cards[0]?.dots);
  assert.equal(dots.caption, 'Each dot is one run: 20 of the 100, quickest to slowest.', 'the pilots flow');
  assert.doesNotMatch(dots.caption + dots.words, /target/i, 'a strip says nothing of a target');
});

await c.check(
  'strips set side by side say what a dot is once when they are of the same runs, and each its own when not',
  () => {
    const made = (count: number, at: (i: number) => number | undefined) =>
      need(dotsOf(need(overRuns(runs(count, at))).finished, 'days', count));
    const [a, b] = [made(100, i => i + 1), made(100, i => 5 * (i + 1))];
    assert.equal(sharedCaption([a, b]), a.caption);
    assert.equal(sharedCaption([a]), a.caption, 'one strip says it for itself');
    assert.equal(sharedCaption([a, made(100, i => (i % 4 === 0 ? undefined : i + 1))]), undefined, 'of different runs');
    assert.equal(sharedCaption([]), undefined, 'no strip, no line');
  },
);

await c.check('on the pilots flow the strip is of the typical times the range is taken from', () => {
  const done = pilotsDone();
  for (const end of [defaultEnd(done), 'declined', null]) {
    const times = timesFor(done, end);
    const typical = need(times.typical);
    const dots = need(need(figuresOf(done, end)).cards[0]?.dots);
    assert.equal(dots.values.length, 20);
    assert.equal(dots.middle, typical.middle);
    // the range is the 10th to the 90th run, which lie between the 2nd and 3rd dots and the 18th and 19th
    assert.ok((dots.values[1] ?? 0) <= typical.low && typical.low <= (dots.values[2] ?? 0), `${end}: the low end`);
    assert.ok((dots.values[17] ?? 0) <= typical.high && typical.high <= (dots.values[18] ?? 0), `${end}: the high`);
    assert.deepEqual(
      dots.values,
      dots.values.toSorted((a, b) => a - b),
    );
  }
  const cards = need(figuresOf(done, defaultEnd(done))).cards;
  assert.deepEqual(
    cards.map(k => k.dots !== undefined),
    [true, false, false, false],
    'only the typical time has dots',
  );
});

await c.check('the scale is from 0 to a round number at or past the slowest dot, and reaches no further', () => {
  assert.deepEqual(scaleOf([[5 * WEEK, 14.4 * WEEK]]), {
    top: 15 * WEEK,
    ticks: [0, 5, 10, 15].map(t => t * WEEK),
    unit: 'weeks',
  });
  assert.equal(scaleOf([[10 * WEEK]]).top, 10 * WEEK, 'a slowest dot on a round number is where the scale ends');
  const quick = scaleOf([[16, 65]]);
  assert.deepEqual([quick.top, quick.unit], [72, 'days'], 'a slowest dot of 65 hours reads in days: 3 of them');
  assert.equal(
    scaleOf([
      [5, 9],
      [30, 40],
    ]).top,
    40,
    'side by side, the scale reaches the slowest of any',
  );
  // that nothing but the dots sets it is the call: `scaleOf` takes no target, which tsc holds
});

// a strip of `values` in hours, with its middle run and words
const strip = (values: number[], middle: number): Dots => ({ values, middle, words: '', caption: '' });
const overlapping = (dots: { x: number; y: number }[], r: number) =>
  dots.flatMap((a, i) => dots.slice(i + 1).filter(b => Math.hypot(a.x - b.x, a.y - b.y) < 2 * r));

await c.check('no dot lies over another or past either side, at a column’s width and a phone’s', () => {
  const done = pilotsDone();
  const dots = need(need(figuresOf(done, defaultEnd(done))).cards[0]?.dots);
  for (const width of [146, 196, 330]) {
    const scale = scaleOf([dots.values]);
    const at = layoutOf(dots, scale, width, tallest([dots.values], scale, width));
    assert.equal(at.dots.length, 20);
    assert.deepEqual(overlapping(at.dots, at.r), [], `${width} px`);
    assert.ok(
      at.dots.every(d => d.x - at.r >= 0 && d.x + at.r <= width && d.y - at.r >= at.over && d.y + at.r <= at.baseline),
      `${width} px: inside`,
    );
    assert.ok(at.r >= 3.5, `${width} px: the dots are a size to see`);
  }
});

await c.check(
  'strips side by side are as tall as each other, a tall stack draws its dots smaller, and the middle run shows over it',
  () => {
    const scale = scaleOf([[1, 20 * WEEK]]);
    const quick = strip(
      Array.from({ length: 20 }, () => WEEK),
      WEEK,
    );
    const spread = strip(
      Array.from({ length: 20 }, (_, i) => i * WEEK),
      10 * WEEK,
    );
    const both = [quick.values, spread.values];
    const stack = tallest(both, scale, 200);
    assert.equal(stack, 20, 'twenty dots in one bin');
    const [a, b] = [layoutOf(quick, scale, 200, stack), layoutOf(spread, scale, 200, stack)];
    assert.equal(a.height, b.height);
    assert.deepEqual(overlapping(a.dots, a.r), [], 'a tower of 20 is drawn smaller, never on itself');
    assert.ok(a.r < 4 && a.dots.every(d => d.y - a.r >= a.over));
    // the middle run's line rises over the tower it stands in, and stays inside the strip
    assert.ok(
      a.middle.top >= a.over && a.dots.every(d => a.middle.top < d.y - a.r),
      'the middle run shows over its stack',
    );
  },
);

await c.check('the numbers at the ends of the scale stay clear of the words under the middle run', () => {
  const scale = scaleOf([[0, 15 * WEEK]]);
  const ends = (middle: number, width: number) => {
    const at = layoutOf(strip([middle], middle), scale, width, 1);
    const [l, r] = [at.middle.label.x, at.middle.label.x + 'middle run'.length * 6.5];
    assert.ok(
      l <= at.middle.x && at.middle.x <= r,
      `${middle / WEEK} weeks at ${width} px: the line is within its words`,
    );
    assert.ok(l >= 0 && r <= width, `${middle / WEEK} weeks at ${width} px: the words are inside`);
    return at.ends.map(e => e.text);
  };
  assert.deepEqual(ends(8.6 * WEEK, 155), ['0', '15 weeks'], 'the words move along their line to keep both');
  assert.deepEqual(ends(8.6 * WEEK, 330), ['0', '15 weeks']);
  assert.deepEqual(ends(0.5 * WEEK, 196), ['15 weeks'], 'a middle run near 0 takes the place of the 0');
  assert.deepEqual(ends(14.8 * WEEK, 196), [], 'and near the end, of both');
});

c.done();
