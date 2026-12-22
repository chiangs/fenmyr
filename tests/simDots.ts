// The strip of dots Simulate draws for the typical time, with no app: that it is every case that finished in every run, which
// cases the 20 dots are (the 3rd, 8th, … 98th of 100 in order, as a quantile dotplot takes them), that the line is where half
// of them are done, the words a screen reader gets, the line that says what a dot is, which is one case, said once for strips
// set side by side when they agree, that on a flow with a target the dots within it are as many as the cases, that the dots
// span what single cases do, the scale strips share (from 0 to a round number at or past the slowest dot and no further), and
// where the dots and words go: no dot over another, none past either side, the same height for strips set side by side, the
// line for half over the stack it stands in, and the numbers at the ends of the scale kept clear of the words under it.
import assert from 'node:assert';
import { dotValues, overRuns } from '../src/kit/process/engine/overRuns.ts';
import type { CaseResult, SimResult } from '../src/kit/process/engine/simulate.ts';
import type { Done } from '../src/kit/process/views/simDone.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { type Dots, dotsOf, layoutOf, scaleOf, sharedCaption, tallest } from '../src/kit/process/views/simDots.ts';
import { defaultEnd, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { pilotsDone } from './support/simPilots.ts';

const c = checks();
const need = <T>(x: T | undefined): T => x ?? assert.fail('nothing worked out');
const WEEK = 168;
const NAMES = { one: 'contract', many: 'contracts' };

// a run whose cases all finished, in `hours`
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
// `count` runs of `each` cases that take 1 to count × each hours between them, in an order no run keeps: the case i of the
// whole takes ((37 × i) mod the whole) + 1, so the cases of a run are far apart in time
const shuffled = (count: number, each: number): SimResult[] => {
  const all = count * each;
  return Array.from({ length: count }, (_, r) =>
    run(Array.from({ length: each }, (_, i) => ((37 * (r * each + i)) % all) + 1)),
  );
};
const NAMED = { one: 'idea', many: 'ideas' };
const stripOf = (results: SimResult[], unit: 'hours' | 'days', runs = results.length, names = NAMES): Dots =>
  need(dotsOf(need(overRuns(results)).finished, unit, runs, names));
const upTo = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);

await c.check('of 100 cases, the dots are the 3rd, 8th, … 98th by time', () => {
  const sorted = upTo(100);
  assert.deepEqual(
    dotValues(sorted),
    upTo(20, 0).map(i => 5 * i + 3),
  );
  assert.deepEqual(dotValues([1, 2, 3]), [1, 2, 3], 'no more cases than dots: one dot each');
  assert.deepEqual(dotValues(Float64Array.from(sorted)), dotValues(sorted), 'a typed array needs no copy');
  // 40 cases: the (i + ½)/20 quantiles by the nearest rank, 1st, 3rd, 5th … 39th
  assert.deepEqual(
    dotValues(upTo(40)),
    upTo(20, 0).map(i => 2 * i + 1),
  );
});

await c.check('the dots are every case of every run, in the order of their times whatever run each came from', () => {
  // ten runs of ten cases, 1 to 100 hours, which no run holds in order
  const o = need(overRuns(shuffled(10, 10)));
  assert.deepEqual(
    o.finished.cases?.dots,
    upTo(20, 0).map(i => 5 * i + 3),
  );
  assert.equal(o.finished.cases?.half, 50, 'half of them are done within 50 hours');
  const dots = stripOf(shuffled(10, 10), 'hours');
  assert.deepEqual(
    dots.values,
    upTo(20, 0).map(i => 5 * i + 3),
  );
  assert.equal(dots.middle, 50);
  assert.ok((dots.values[9] ?? 0) <= dots.middle && dots.middle < (dots.values[10] ?? 0), 'between the 10th and 11th');
});

await c.check('a kind with no case finished has no strip, and one with few has a dot for each', () => {
  assert.equal(dotsOf(need(overRuns([run([]), run([])])).finished, 'hours', 2, NAMES), undefined, 'none to draw');
  assert.deepEqual(need(overRuns([run([3, 1]), run([2])])).finished.cases, { dots: [1, 2, 3], half: 2 });
  const dots = (n: number) => need(overRuns([run(upTo(n))])).finished.cases?.dots.length;
  assert.deepEqual([dots(19), dots(20), dots(21)], [19, 20, 20], 'one dot each up to 20 cases, and then 20');
});

await c.check(
  'the words say how many dots, what each is, of how many runs, from what to what and where half are done',
  () => {
    assert.equal(
      stripOf(shuffled(10, 10), 'hours').words,
      '20 dots, each 1 in 20 contracts of the 10 runs: from 3 to 98 hours, half of them within 50 hours.',
    );
    assert.equal(
      stripOf(shuffled(10, 10), 'days', 100, NAMED).words,
      '20 dots, each 1 in 20 ideas of the 100 runs: from 0.1 to 4.1 days, half of them within 2.1 days.',
      'a case is called what the flow calls it',
    );
    assert.equal(
      stripOf([run([24, 48, 72])], 'days', 100).words,
      '3 dots, each one contract of the 100 runs: from 1 to 3 days, half of them within 2 days.',
    );
    assert.equal(stripOf([run([5])], 'hours', 100).words, '1 dot, one contract of the 100 runs: all 5 hours.');
    const same = Array.from({ length: 10 }, () => run(upTo(5).map(() => 72)));
    assert.equal(stripOf(same, 'days', 100).words, '20 dots, each 1 in 20 contracts of the 100 runs: all 3 days.');
    for (const dots of [stripOf(shuffled(10, 10), 'hours'), stripOf([run([5])], 'hours', 100)])
      assert.doesNotMatch(dots.words + dots.caption, /middle run/i, 'a dot is a case and not a run');
  },
);

await c.check('a strip says in a line that a dot is 1 in 20 of the cases, or one case when it has fewer', () => {
  assert.equal(stripOf(shuffled(10, 10), 'hours').caption, 'Each dot is 1 in 20 contracts.');
  assert.equal(stripOf(shuffled(10, 10), 'hours', 10, NAMED).caption, 'Each dot is 1 in 20 ideas.');
  assert.equal(stripOf([run([24, 48, 72])], 'days').caption, 'Each dot is one contract.');
  assert.equal(stripOf([run([5])], 'hours', 1, NAMED).caption, 'Each dot is one idea.');
  const done = pilotsDone();
  const dots = need(need(figuresOf(done, defaultEnd(done))).cards[0]?.dots);
  assert.equal(dots.caption, 'Each dot is 1 in 20 ideas.', 'the pilots flow, which calls its cases ideas');
  assert.equal(dots.values.length, 20, 'as many dots as it says');
});

await c.check(
  'strips set side by side say what a dot is once when they say the same, and each its own when not',
  () => {
    const [a, b] = [stripOf(shuffled(10, 10), 'days'), stripOf(shuffled(20, 10), 'days')];
    assert.equal(sharedCaption([a, b]), a.caption);
    assert.equal(sharedCaption([a]), a.caption, 'one strip says it for itself');
    assert.equal(sharedCaption([a, stripOf([run([24, 48])], 'days')]), undefined, '1 in 20 and one case');
    assert.equal(sharedCaption([]), undefined, 'no strip, no line');
  },
);

// the hours of every case that finished in every run and reached `end` (any end when none), from the quickest
const everyCase = (done: Done, end: string | null): number[] =>
  done.results
    .flatMap(r =>
      r.cases.flatMap(k =>
        k.hours !== undefined && k.end !== undefined && (end === null || k.end === end) ? [k.hours] : [],
      ),
    )
    .toSorted((a, b) => a - b);
const percentile = (sorted: number[], pct: number): number =>
  sorted[Math.max(1, Math.ceil((pct * sorted.length) / 100)) - 1] ?? assert.fail('no cases');

// Legal reviews 6 contracts a week for 26 weeks, two of them, in 8 hours of work each and 48 in all, against a target of 4 days
const legal = (): Done =>
  need(
    doneAll(
      readFlow({
        v: 1,
        name: 'Contracts',
        volume: { perWeek: 6, weeks: 26, one: 'contract', many: 'contracts', cards: ['vol'] },
        target: { hours: 96, cards: ['t'] },
        people: [
          { id: 'owner', name: 'Owner' },
          { id: 'legal', name: 'Legal', people: { count: 2, cards: ['c'] } },
        ],
        fields: [],
        steps: [
          { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['start'] }, days: [] },
          {
            id: 'review',
            name: 'Legal review',
            by: 'legal',
            takes: 48,
            takesSaid: { cards: ['rev'] },
            work: 8,
            workSaid: { cards: ['w'] },
            days: [],
          },
        ],
        moves: [
          { id: 'm1', from: 'submit', to: 'review' },
          { id: 'm2', from: 'review', to: 'done' },
        ],
        ends: [{ id: 'done', name: 'Done' }],
        cases: [{ id: 'k', name: 'K' }],
      }),
    ),
  );

await c.check('the dots within the target are as many as the cases within it', () => {
  for (const [name, done] of [
    ['Legal', legal()],
    ['pilots', pilotsDone()],
  ] as const) {
    const target = need(done.flow.target?.hours);
    const end = defaultEnd(done);
    const dots = need(need(figuresOf(done, end)).cards[0]?.dots);
    const share = (hours: number[]) => hours.filter(h => h <= target).length / hours.length;
    const [ofDots, ofCases] = [share(dots.values), share(everyCase(done, end))];
    assert.ok(
      Math.abs(ofDots - ofCases) <= 0.05,
      `${name}: ${ofDots} of the dots and ${ofCases} of the cases are within it`,
    );
    if (name === 'Legal') {
      assert.deepEqual([dots.values.filter(h => h <= target).length, Math.round(ofCases * 100)], [15, 74]);
      assert.equal(
        dots.words,
        '20 dots, each 1 in 20 contracts of the 100 runs: from 0.9 to 7.5 days, half of them within 2.9 days.',
      );
    }
  }
});

await c.check(
  'the dots span what single cases do: the 3rd to the 18th within their 10th to 90th, the 1st and the 20th beyond',
  () => {
    for (const [name, done] of [
      ['Legal', legal()],
      ['pilots', pilotsDone()],
    ] as const) {
      for (const end of [defaultEnd(done), null]) {
        const cases = everyCase(done, end);
        const dots = need(need(figuresOf(done, end)).cards[0]?.dots).values;
        const [low, high] = [percentile(cases, 10), percentile(cases, 90)];
        const at = `${name}, ${end ?? 'every end'}`;
        assert.equal(dots.length, 20, at);
        assert.ok(
          (dots[2] ?? 0) >= low && (dots[17] ?? 0) <= high,
          `${at}: the 3rd to the 18th are within the 10th to the 90th`,
        );
        assert.ok((dots[0] ?? 0) < low && (dots[19] ?? 0) > high, `${at}: the 1st and the 20th are beyond them`);
        // as close as that where the times rise steadily, as those of the end people come to do; with every end counted the quick
        // ways out lie in a lump, and the 3rd dot, the 12.5th percentile, is far above the 10th
        if (end !== null)
          assert.ok((dots[2] ?? 0) <= low * 1.1 && (dots[17] ?? 0) >= high * 0.9, `${at}: and within a tenth of them`);
        assert.deepEqual(
          dots,
          dots.toSorted((a, b) => a - b),
        );
      }
    }
  },
);

await c.check('the line is where half of the cases are done, for every end the pilots reach', () => {
  const done = pilotsDone();
  for (const end of [defaultEnd(done), 'declined', null]) {
    const dots = need(need(figuresOf(done, end)).cards[0]?.dots);
    assert.equal(dots.middle, percentile(everyCase(done, end), 50), `${end}`);
    const above = dots.values.filter(v => v > dots.middle).length;
    assert.ok(above >= 9 && above <= 11, `${end}: about as many dots each side of it, ${above} above`);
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

// a strip of `values` in hours, with the time half are done within and no words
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
  'strips side by side are as tall as each other, a tall stack draws its dots smaller, and the line for half shows over it',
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
    // the line for half rises over the tower it stands in, and stays inside the strip
    assert.ok(
      a.middle.top >= a.over && a.dots.every(d => a.middle.top < d.y - a.r),
      'the line for half shows over its stack',
    );
  },
);

await c.check('the numbers at the ends of the scale stay clear of the words under the line for half', () => {
  const scale = scaleOf([[0, 15 * WEEK]]);
  const ends = (middle: number, width: number) => {
    const at = layoutOf(strip([middle], middle), scale, width, 1);
    const [l, r] = [at.middle.label.x, at.middle.label.x + 'half'.length * 6.5];
    assert.ok(
      l <= at.middle.x && at.middle.x <= r,
      `${middle / WEEK} weeks at ${width} px: the line is within its words`,
    );
    assert.ok(l >= 0 && r <= width, `${middle / WEEK} weeks at ${width} px: the words are inside`);
    return at.ends.map(e => e.text);
  };
  assert.deepEqual(ends(8.6 * WEEK, 155), ['0', '15 weeks'], 'the words move along their line to keep both');
  assert.deepEqual(ends(8.6 * WEEK, 330), ['0', '15 weeks']);
  assert.deepEqual(ends(0.5 * WEEK, 196), ['15 weeks'], 'a line for half near 0 takes the place of the 0');
  assert.deepEqual(ends(14.8 * WEEK, 196), [], 'and near the end, of both');
});

c.done();
