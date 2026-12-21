// The figures Simulate gives, with no app: how a time is told (hours, days or weeks, one unit for a figure and its range),
// which end the figures are for and the choice, the four cards with the range 8 in 10 runs fall in and then the middle run, the
// bars of how long cases take (their shares add up to 1, the target on the axis, a bar that holds cases both sides of it), and
// the choice that sends cases back most. On the pilots flow, and on runs made by hand.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import type { CaseResult, SimResult } from '../src/kit/process/engine/simulate.ts';
import { mostSentBack, sentBackBy } from '../src/kit/process/views/simBack.ts';
import { barsOf } from '../src/kit/process/views/simBars.ts';
import { type Done, doneOf } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, endOptions, figuresOf, reachLine, timesFor } from '../src/kit/process/views/simFigures.ts';
import { inUnit, percentRange, percentText, rangeText, timeText, unitFor } from '../src/kit/process/views/simTime.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { sim } from './support/simFlow.ts';
import { pilots, pilotsDone } from './support/simPilots.ts';

const c = checks();

// a flow with the ends `done` and `refused`, and a case of each end with the hours it took
const flow = (more: Record<string, unknown> = {}): Flow =>
  readFlow(sim({ volume: { perWeek: 1, weeks: 1, cards: ['x'] }, ...more }));
const kase = (n: number, end: string | undefined, hours: number | undefined, path: string[] = []): CaseResult => ({
  n,
  name: `Case ${n}`,
  start: 0,
  ...(end === undefined ? {} : { end }),
  ...(hours === undefined ? {} : { hours }),
  waited: {},
  path,
  broke: [],
});
const run = (cases: CaseResult[]): SimResult => ({ weeks: 1, ends: ['done', 'refused'], rules: [], cases, queues: [] });
const many = (cases: (run: number) => CaseResult[]): SimResult[] => Array.from({ length: 10 }, (_, i) => run(cases(i)));
const made = (f: Flow, results: SimResult[]): Done => {
  const done = doneOf(f, results);
  if (!done) assert.fail('no runs');
  return done;
};

await c.check('a time is told in hours up to two days, days up to two weeks and weeks after, to a tenth', () => {
  assert.deepEqual(
    [47, 48, 335, 336].map(h => unitFor(h)),
    ['hours', 'days', 'days', 'weeks'],
  );
  assert.equal(timeText(36), '36 hours');
  assert.equal(timeText(1), '1 hour');
  assert.equal(timeText(60), '2.5 days');
  assert.equal(timeText(24 * 7 * 6), '6 weeks');
  assert.equal(timeText(1253), '7.5 weeks');
  assert.equal(timeText(0), '0 hours');
  assert.equal(timeText(0.01, 'hours'), '0.1 hours', 'a time above nothing is never shown as 0');
  assert.equal(timeText(24 * 7, 'weeks'), '1 week');
  assert.equal(timeText(24 * 14), '2 weeks');
  assert.equal(percentText(0.384), '38%');
});

await c.check('a range is in the unit of its figure, even when its ends would read in others', () => {
  // the middle is in days, the low is under two days and the high is over two weeks
  assert.equal(rangeText(30, 400, 'days'), '1.3 to 16.7 days');
  assert.equal(rangeText(3, 30, 'hours'), '3 to 30 hours');
  assert.equal(rangeText(1008, 1008, 'weeks'), '6 weeks');
  assert.equal(rangeText(1008, 1010, 'weeks'), '6 weeks', 'two ends that read the same are one time');
  assert.equal(inUnit(100, 'weeks'), 0.6);
});

await c.check('the figures are for the end that takes longest among those a tenth of the cases reach', () => {
  const f = flow();
  const few = made(
    f,
    many(() => [
      ...Array.from({ length: 20 }, (_, i) => kase(i, 'done', 10)),
      kase(30, 'refused', 500),
      kase(31, 'refused', 500),
    ]),
  );
  assert.equal(defaultEnd(few), 'done', '2 of 22 is under a tenth, so a rare slow way out doesn’t lead');
  const some = made(
    f,
    many(() => [
      ...Array.from({ length: 20 }, (_, i) => kase(i, 'done', 10)),
      kase(30, 'refused', 500),
      kase(31, 'refused', 500),
      kase(32, 'refused', 500),
    ]),
  );
  assert.equal(defaultEnd(some), 'refused', '3 of 23 is a tenth');
  assert.deepEqual(
    endOptions(some).map(o => [o.id, o.name, o.count]),
    [
      ['done', 'Done', 20],
      ['refused', 'Refused', 3],
    ],
  );
  assert.equal(timesFor(some, null).count.middle, 23, 'every case is the cases of every end');
  assert.equal(reachLine(some, 'refused'), '3 of 23 cases end at Refused');
  assert.equal(reachLine(some, null), '23 of 23 cases reach an end');
  const none = made(
    f,
    many(() => [kase(1, undefined, undefined)]),
  );
  assert.equal(defaultEnd(none), null, 'with no case finished it is every case');
  assert.equal(figuresOf(none, null), undefined, 'and there is no time to give');
});

await c.check(
  'the cards are the range 8 in 10 runs fall in, then the middle run, in the unit of the middle figure',
  () => {
    const f = flow();
    // the runs differ by an hour each, so the middle is the 5th and the range the 1st to the 9th
    const done = made(
      f,
      many(i => Array.from({ length: 10 }, (_, n) => kase(n, 'done', 20 + 24 * i + n))),
    );
    const got = figuresOf(done, 'done');
    assert.equal(got?.unit, 'days');
    assert.deepEqual(
      got?.cards.map(x => [x.label, x.range, x.middle]),
      [
        ['Half are done within', '1 to 9 days', '5 days in the middle run'],
        ['The slowest tenth take over', '1.2 to 9.2 days', '5.2 days in the middle run'],
      ],
    );
    const hours = made(
      f,
      many(() => [kase(1, 'done', 10), kase(2, 'done', 100)]),
    );
    assert.deepEqual(
      figuresOf(hours, 'done')?.cards.map(x => x.range),
      ['10 hours', '100 hours'],
      'the same unit for each figure',
    );
  },
);

await c.check('a range whose two ends read the same says it once, not 100% to 100%', () => {
  const f = flow({ target: { hours: 168, cards: ['t'] } });
  // every case of every run is within the target, so the share that meet it is 100% in the 10th run and in the 90th
  const every = figuresOf(
    made(
      f,
      many(() => [kase(1, 'done', 100), kase(2, 'done', 120)]),
    ),
    'done',
  )?.cards;
  assert.equal(every?.[2]?.range, '100%');
  assert.equal(every?.[2]?.middle, '', 'and with no middle run under it, which is the same');
  assert.equal(percentRange(0.3, 0.45), '30% to 45%', 'two that differ are a range');
  assert.equal(percentRange(0.304, 0.296), '30%', 'and two that round alike are one');
  // the same when the choice that sends cases back sends as many in every run
  const path = ['review', 'check', 'review'];
  const back = figuresOf(
    made(
      flow(),
      many(() => [kase(1, 'done', 100, path), kase(2, 'done', 100, path)]),
    ),
    'done',
  )?.cards.find(x => x.id === 'back');
  assert.equal(back?.range, '2 cases', 'a count that is the same in every run is said once');
});

await c.check(
  'with a target the middle figure over it is red and says so in words, with the share that meet it',
  () => {
    const f = flow({ target: { hours: 168, cards: ['t'] } });
    const late = made(
      f,
      many(() => [kase(1, 'done', 200), kase(2, 'done', 300), kase(3, 'done', 100)]),
    );
    const cards = figuresOf(late, 'done')?.cards;
    assert.deepEqual(
      cards?.map(x => x.id),
      ['typical', 'slow', 'target'],
    );
    assert.deepEqual(
      cards?.map(x => x.red),
      [true, false, true],
    );
    assert.equal(cards?.[0]?.note, 'Over the target of 7 days');
    assert.deepEqual(
      [cards?.[2]?.label, cards?.[2]?.range, cards?.[2]?.note],
      ['Meet the target', '33%', 'Fewer than half meet the target of 7 days'],
    );
    const early = made(
      f,
      many(() => [kase(1, 'done', 100), kase(2, 'done', 120), kase(3, 'done', 300)]),
    );
    const fine = figuresOf(early, 'done')?.cards;
    assert.deepEqual(
      fine?.map(x => x.red),
      [false, false, false],
    );
    assert.equal(fine?.[0]?.note, 'Within the target of 7 days');
    assert.equal(fine?.[2]?.range, '67%');
    const bare = figuresOf(
      made(
        flow(),
        many(() => [kase(1, 'done', 100)]),
      ),
      'done',
    );
    assert.deepEqual(
      bare?.cards.map(x => x.id),
      ['typical', 'slow'],
      'without a target there is no card for it',
    );
    assert.equal(bare?.cards[0]?.note, '');
  },
);

await c.check(
  'on the pilots flow: the figures for the end that takes longest, in weeks, and the cases sent back',
  () => {
    const done = pilotsDone();
    assert.equal(defaultEnd(done), 'approved');
    assert.deepEqual(
      figuresOf(done, 'approved')?.cards.map(x => [x.label, x.range, x.note, x.middle]),
      [
        ['Half are done within', '6.4 to 11.6 weeks', 'Over the target of 6 weeks', '8.6 weeks in the middle run'],
        ['The slowest tenth take over', '8.8 to 15.7 weeks', '', '11.8 weeks in the middle run'],
        ['Meet the target', '6% to 47%', 'Fewer than half meet the target of 6 weeks', '21% in the middle run'],
        [
          'Sent back by “Send back for detail”',
          '34 to 50 ideas',
          'Of about 119, at least once',
          '42 ideas in the middle run',
        ],
      ],
    );
    assert.equal(
      figuresOf(done, 'declined')?.cards[0]?.middle,
      '28.9 hours in the middle run',
      'a quick way out is told in its own unit',
    );
  },
);

await c.check('the bars’ shares add up to 1, are as wide as a round number, and put the target on the axis', () => {
  const done = pilotsDone();
  const chart = barsOf(done, 'approved', 'weeks');
  assert.ok(chart);
  const total = chart.bars.reduce((sum, b) => sum + b.within + b.later, 0);
  assert.ok(Math.abs(total - 1) < 1e-9, `the shares add up to ${total}`);
  assert.ok(chart.bars.length <= 24);
  assert.deepEqual(
    chart.bars.slice(0, 2).map(b => [b.from, b.to]),
    [
      [0, 2],
      [2, 4],
    ],
    'two weeks wide',
  );
  assert.deepEqual(chart.aim, { at: 6, label: 'Target, 6 weeks' });
  assert.ok(
    chart.bars.every(b => (b.to <= 6 ? b.later === 0 : b.from < 6 || b.within === 0)),
    'a bar that ends within the target holds no later case, and one that starts at it no case within it, one that meets it exactly included',
  );
  assert.equal(chart.ticks[0]?.label, '0 weeks');
  assert.equal(chart.said, 'The ideas that end at Pilot approved, in all 100 runs together.');
  assert.match(chart.bars[0]?.words ?? '', /^0 to 2 weeks: .+% of ideas$/);
});

await c.check(
  'a bar the target falls inside holds cases of both kinds, and a target far off the chart is left off it',
  () => {
    const f = flow({ target: { hours: 240, cards: ['t'] } });
    const done = made(
      f,
      many(() => [kase(1, 'done', 238), kase(2, 'done', 245), kase(3, 'done', 400), kase(4, 'done', 500)]),
    );
    const chart = barsOf(done, 'done', 'weeks');
    const middle = chart?.bars.find(b => b.from <= 240 / 168 && 240 / 168 < b.to);
    assert.ok(
      middle && middle.within > 0 && middle.later > 0,
      'the bar of 1.4 to 1.6 weeks has cases on both sides of 10 days',
    );
    const far = made(
      flow({ target: { hours: 24 * 365, cards: ['t'] } }),
      many(() => [kase(1, 'done', 100), kase(2, 'done', 200)]),
    );
    const off = barsOf(far, 'done', 'weeks');
    assert.equal(off?.aim, undefined);
    const bare = barsOf(
      made(
        flow(),
        many(() => [kase(1, 'done', 100)]),
      ),
      'done',
      'days',
    );
    assert.equal(bare?.aim, undefined);
    assert.equal(bare?.said, 'The cases that end at Done, in all 10 runs together.');
    assert.equal(
      barsOf(
        made(
          f,
          many(() => [kase(1, undefined, undefined)]),
        ),
        null,
        'days',
      ),
      undefined,
      'no bars with no finished case',
    );
  },
);

await c.check('what sent a case back is the last decision between its visits, when the way it took is a choice', () => {
  const f = pilots();
  assert.deepEqual(sentBackBy(f, ['triage', 'detail', 'triage', 'assessment']), [
    { step: 'triage', choice: 'Send back for detail' },
  ]);
  assert.deepEqual(
    sentBackBy(f, ['triage', 'assessment', 'security']),
    [],
    'a case that goes straight on was not sent back',
  );
  assert.deepEqual(
    sentBackBy(f, ['triage', 'detail', 'triage', 'detail', 'triage']),
    [{ step: 'triage', choice: 'Send back for detail' }],
    'a case counts once for each choice, however often it went round',
  );
  const plain: Flow = {
    ...f,
    moves: f.moves.map(m => {
      const { choice: _choice, share: _share, ...rest } = m;
      return m.id === 'triage-detail' ? rest : m;
    }),
  };
  assert.deepEqual(sentBackBy(plain, ['triage', 'detail', 'triage']), [], 'a way with no words is no choice');
  const back = mostSentBack(f, pilotsDone().results);
  assert.equal(back?.choice, 'Send back for detail');
  assert.deepEqual(back?.cases, { middle: 42, low: 34, high: 50 });
  assert.equal(
    mostSentBack(
      f,
      many(() => [kase(1, 'done', 1, ['triage', 'assessment'])]),
    ),
    undefined,
    'none when no case goes back',
  );
});

c.done();
