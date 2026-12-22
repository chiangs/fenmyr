// The strip of dots Simulate draws for the typical time, with no app: that it is every case that finished in every run, which
// cases the 20 dots are (the 3rd, 8th, … 98th of 100 in order, as a quantile dotplot takes them), that the line is where half
// of them are done, the words a screen reader gets, with the target when the flow has one, the line that says what a dot is,
// which is one case, said once for strips set side by side when they agree, that on a flow with a target the dots within it
// are as many as the cases, and the dots drawn left of the target's dashed line as many as the dots within it, that the dots
// span what single cases do, and the scale strips share: from 0 to a round number at or past the slowest dot, reaching the
// target unless it is far past every dot. Where the dots and words go is in simDotsLayout.ts.
import assert from 'node:assert';
import { dotValues, overRuns } from '../src/kit/process/engine/overRuns.ts';
import type { CaseResult, SimResult } from '../src/kit/process/engine/simulate.ts';
import type { Done } from '../src/kit/process/views/simDone.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { type Dots, dotsOf, layoutOf, scaleOf, sharedCaption, tallest } from '../src/kit/process/views/simDots.ts';
import { defaultEnd, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { timeText } from '../src/kit/process/views/simTime.ts';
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
const stripOf = (
  results: SimResult[],
  unit: 'hours' | 'days',
  runs = results.length,
  names = NAMES,
  target?: number,
): Dots => need(dotsOf(need(overRuns(results)).finished, unit, runs, names, target));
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

await c.check('a flow with a target says so at the end of the words, in the unit it reads best in', () => {
  assert.equal(
    stripOf(shuffled(10, 10), 'hours', 10, NAMES, 96).words,
    '20 dots, each 1 in 20 contracts of the 10 runs: from 3 to 98 hours, half of them within 50 hours, against a target of 4 days.',
  );
  assert.equal(
    stripOf(shuffled(10, 10), 'days', 100, NAMED, 6 * WEEK).words,
    '20 dots, each 1 in 20 ideas of the 100 runs: from 0.1 to 4.1 days, half of them within 2.1 days, against a target of 6 weeks.',
  );
  const same = Array.from({ length: 10 }, () => run(upTo(5).map(() => 72)));
  assert.equal(
    stripOf(same, 'days', 100, NAMES, 96).words,
    '20 dots, each 1 in 20 contracts of the 100 runs: all 3 days, against a target of 4 days.',
  );
  assert.equal(
    stripOf([run([5])], 'hours', 100, NAMES, 96).words,
    '1 dot, one contract of the 100 runs: all 5 hours, against a target of 4 days.',
  );
  assert.equal(stripOf(shuffled(10, 10), 'hours').words.includes('target'), false, 'a flow with none says none');
  assert.equal(
    stripOf(shuffled(10, 10), 'hours', 10, NAMES, 96).caption,
    'Each dot is 1 in 20 contracts.',
    'the line under the strip is the same',
  );
});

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

// how many dots of `dots` the strip draws left of the target's dashed line on a strip `width` px wide, and that it draws it
const drawnWithin = (dots: Dots, target: number, width: number): number => {
  const scale = scaleOf([dots.values], target);
  const at = layoutOf(dots, scale, width, tallest([dots.values], scale, width));
  assert.equal(
    at.target?.x,
    ((scale.aim ?? NaN) / scale.top) * width,
    `${width} px: the line is where the scale puts it`,
  );
  return at.dots.filter(d => d.x < (at.target?.x ?? NaN)).length;
};

await c.check(
  'the dots within the target are as many as the cases within it, and the strip draws them left of its line',
  () => {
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
      const within = dots.values.filter(h => h <= target).length;
      // at every width a card or a column takes, from the narrowest card to a wide screen
      for (const width of [144, 196, 330, 520, 1000])
        assert.equal(drawnWithin(dots, target, width), within, `${name}, ${width} px: dots left of the line`);
      assert.ok(
        dots.words.endsWith(`, against a target of ${timeText(target)}.`),
        `${name}: the words name the target`,
      );
      if (name === 'Legal') {
        assert.deepEqual([within, Math.round(ofCases * 100)], [15, 74]);
        assert.equal(
          dots.words,
          '20 dots, each 1 in 20 contracts of the 100 runs: from 0.9 to 7.5 days, half of them within 2.9 days, against a target of 4 days.',
        );
      }
    }
  },
);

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

await c.check('the scale is from 0 to a round number, and reaches the target unless it is far past every dot', () => {
  assert.deepEqual(scaleOf([[5 * WEEK, 14.4 * WEEK]]), {
    top: 15 * WEEK,
    ticks: [0, 5, 10, 15].map(t => t * WEEK),
    unit: 'weeks',
  });
  assert.deepEqual(scaleOf([[5 * WEEK, 14.4 * WEEK]], 6 * WEEK), {
    top: 15 * WEEK,
    ticks: [0, 5, 10, 15].map(t => t * WEEK),
    unit: 'weeks',
    aim: 6 * WEEK,
  });
  assert.equal(scaleOf([[10 * WEEK]]).top, 10 * WEEK, 'a slowest dot on a round number is where the scale ends');
  assert.equal(scaleOf([[10 * WEEK]], 18 * WEEK).top, 20 * WEEK, 'a target past the dots stretches it');
  assert.equal(scaleOf([[10 * WEEK]], 20 * WEEK).aim, 20 * WEEK, 'a target twice the slowest dot is still marked');
  const far = scaleOf([[16, 65]], 6 * WEEK);
  assert.equal(far.aim, undefined, 'a target more than twice the slowest dot is left off');
  const quick = scaleOf([[16, 65]]);
  assert.deepEqual([far.top, far.unit], [quick.top, quick.unit], 'and sets nothing');
  assert.deepEqual([quick.top, quick.unit], [72, 'days'], 'a slowest dot of 65 hours reads in days: 3 of them');
  assert.equal(
    scaleOf([
      [5, 9],
      [30, 40],
    ]).top,
    40,
    'side by side, the scale reaches the slowest of any',
  );
});

c.done();
