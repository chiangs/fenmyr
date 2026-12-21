// Simulate's changes side by side, with no app, on runs made by hand: each run of a change is paired with the same run of the
// process as it is now (more than 6 in 10 pairs say faster or slower when the middle pair saves or adds at least 5% of its
// typical time, and between 4 and 6 in 10, or a smaller saving, is no clear difference whatever the middle figures say), what
// each pair saves, what a change does to the queue (gone, shorter, moved to someone, worse, none, and not
// moved by a difference that is luck) and the words for where it went, the columns a trial makes (a change that can't be made
// on its own is only in the last, an earlier version is a column named by its label, a change that did nothing is in none),
// and the lines of every column on one scale. (tests/simHeadline.ts has the headline.)
import assert from 'node:assert';
import type { Queue } from '../src/kit/process/engine/simulate.ts';
import { variantsOf } from '../src/kit/process/views/simColumns.ts';
import type { Done } from '../src/kit/process/views/simDone.ts';
import { CLEAR_SAVING, pairOf, sureOf } from '../src/kit/process/views/simPaired.ts';
import { plotOf } from '../src/kit/process/views/simPlot.ts';
import { type Effect, effectOf, queueWords } from '../src/kit/process/views/simQueue.ts';
import { checks } from './support/checks.ts';
import { LOW, trying } from './support/simChanges.ts';
import { pilots } from './support/simPilots.ts';
import { grows, holds, hundred, kase, made, result } from './support/simRuns.ts';

const c = checks();

const words = (now: Done, other: Done) => sureOf(pairOf(now, other, 'done')).words;

await c.check(
  'a change is paired run by run: more than 6 in 10 is faster or slower, 4 to 6 is no clear difference',
  () => {
    const now = hundred(() => 100);
    const faster = (n: number) => hundred(i => (i < n ? 90 : 110));
    assert.equal(words(now, faster(61)), 'Faster in 61 of 100 runs of this model');
    assert.equal(words(now, faster(100)), 'Faster in 100 of 100 runs of this model');
    assert.equal(words(now, faster(60)), 'No clear difference', '60 of 100 is not more than 6 in 10');
    assert.equal(words(now, faster(40)), 'No clear difference', 'nor is 60 slower');
    assert.equal(words(now, faster(39)), 'Slower in 61 of 100 runs of this model', 'and 61 slower is said as plainly');
    assert.equal(words(now, faster(0)), 'Slower in 100 of 100 runs of this model');
    assert.equal(
      words(
        now,
        hundred(() => 100),
      ),
      'No clear difference',
      'a run that took as long is neither',
    );
    assert.equal(
      words(
        now,
        hundred(i => (i < 50 ? 90 : 100)),
      ),
      'No clear difference',
      '50 faster, 50 the same',
    );
  },
);

await c.check(
  'winning more than 6 in 10 pairs is not enough: the middle pair saves or adds at least 5% of its typical time',
  () => {
    assert.equal(CLEAR_SAVING, 0.05);
    const now = hundred(() => 100);
    // 70 of 100 pairs won, and the other 30 lost, by the same hours each way
    const by = (hours: number) => hundred(i => (i < 70 ? 100 - hours : 100 + hours));
    assert.equal(words(now, by(1)), 'No clear difference', 'winning 7 in 10 by 1% is not clearly faster');
    assert.equal(words(now, by(6)), 'Faster in 70 of 100 runs of this model', 'by 6% it is');
    assert.equal(words(now, by(5)), 'Faster in 70 of 100 runs of this model', 'and by 5% exactly');
    assert.equal(words(now, by(4.9)), 'No clear difference', 'but not by 4.9%');
    assert.equal(words(now, by(-1)), 'No clear difference', 'losing 7 in 10 by 1% is not clearly slower');
    assert.equal(words(now, by(-6)), 'Slower in 70 of 100 runs of this model', 'by 6% it is');
    // the share is of the typical time in the middle pair, so the same hours count for less in a longer process
    const long = hundred(() => 1000);
    assert.equal(
      words(
        long,
        hundred(i => (i < 70 ? 940 : 1060)),
      ),
      'Faster in 70 of 100 runs of this model',
    );
    assert.equal(
      words(
        long,
        hundred(i => (i < 70 ? 994 : 1006)),
      ),
      'No clear difference',
    );
  },
);

await c.check('what each pair saves: the middle pair’s hours and the range 8 in 10 pairs fall in', () => {
  const now = hundred(() => 100);
  // the change saves 0 to 9 hours, each in ten of the pairs
  const p = pairOf(
    now,
    hundred(i => 100 - (i % 10)),
    'done',
  );
  assert.deepEqual(p.saved, { low: 0, middle: 4, high: 8 });
  assert.equal(p.middleWas, 100);
  const slower = pairOf(
    now,
    hundred(i => 100 + (i % 10)),
    'done',
  );
  assert.deepEqual(slower.saved, { low: -9, middle: -5, high: -1 }, 'less when it takes longer');
});

await c.check('the middle figures do not decide it, the pairs do', () => {
  const now = hundred(() => 100);
  // faster in 60 runs by a hair and slower in 40: the middle run of the change is the faster one
  const hair = hundred(i => (i < 60 ? 99 : 101));
  assert.ok(
    (hair.over.finished.typical?.middle ?? 0) < (now.over.finished.typical?.middle ?? 0),
    'its middle is under',
  );
  assert.equal(words(now, hair), 'No clear difference');
  // the same set of times in the other order is faster in half the runs and slower in the other half
  const up = hundred(i => 100 + i);
  const down = hundred(i => 199 - i);
  assert.equal(up.over.finished.typical?.middle, down.over.finished.typical?.middle, 'the same middle');
  assert.equal(words(up, down), 'No clear difference');
});

await c.check(
  'a run with no case that reaches the end on either side is left out, and with none the words say so',
  () => {
    const now = made([result(100), result(100), result(100)]);
    const some = made([result(90), { ...result(0), cases: [{ ...kase(0), end: 'refused' }] }, result(90)]);
    assert.deepEqual(pairOf(now, some, 'done'), {
      faster: 2,
      slower: 0,
      runs: 2,
      saved: { low: 10, middle: 10, high: 10 },
      middleWas: 100,
    });
    assert.equal(sureOf(pairOf(now, some, 'done')).words, 'Faster in 2 of 2 runs of this model');
    const none = made([{ ...result(0), cases: [] }]);
    assert.equal(sureOf(pairOf(now, none, 'done')).words, 'Nothing to compare');
    assert.equal(pairOf(now, none, 'done').saved, undefined, 'and no saving');
    assert.equal(
      sureOf({ faster: 1, slower: 0, runs: 1, saved: { low: 10, middle: 10, high: 10 }, middleWas: 100 }).words,
      'Faster in 1 of 1 run of this model',
      'a run, said in the singular',
    );
  },
);

const effect = (now: Queue[], change: (run: number) => Queue[]): Effect =>
  effectOf(
    hundred(
      () => 100,
      () => now,
    ),
    hundred(() => 100, change),
  );

await c.check('what a change does to a queue: gone, shorter, moved, worse or none', () => {
  const now = [grows('lead', 20), holds('boss', 0)];
  assert.deepEqual(
    effect(now, () => [holds('lead', 0), holds('boss', 0)]),
    { kind: 'gone', from: ['lead'] },
  );
  assert.deepEqual(
    effect(now, () => [grows('lead', 5), holds('boss', 0)]),
    { kind: 'shorter', from: ['lead'] },
  );
  assert.deepEqual(
    effect(now, () => [holds('lead', 0), grows('boss', 12)]),
    {
      kind: 'moved',
      from: ['lead'],
      to: ['boss'],
    },
  );
  assert.deepEqual(
    effect(now, () => [grows('lead', 40), holds('boss', 0)]),
    { kind: 'worse', to: ['lead'] },
  );
  assert.deepEqual(
    effect(now, () => now),
    { kind: 'none' },
  );
  assert.deepEqual(
    effect([holds('lead', 0)], () => [grows('lead', 9)]),
    { kind: 'worse', to: ['lead'] },
    'a new queue',
  );
});

await c.check('a queue that stopped growing but is not halved is shorter, not gone', () => {
  const now = [grows('lead', 20)];
  assert.deepEqual(
    effect(now, () => [holds('lead', 11)]),
    { kind: 'shorter', from: ['lead'] },
  );
  assert.deepEqual(
    effect(now, () => [holds('lead', 10)]),
    { kind: 'gone', from: ['lead'] },
    'half is enough',
  );
  assert.deepEqual(
    effect([grows('lead', 20), grows('boss', 8)], () => [holds('lead', 0), grows('boss', 8)]),
    { kind: 'shorter', from: ['lead'] },
    'a queue that still grows elsewhere is not gone',
  );
});

await c.check(
  'a queue is moved only by a difference that holds in more than 6 in 10 runs, and no one is named for luck',
  () => {
    const now = [grows('lead', 20), grows('boss', 10)];
    // the boss's line is longer in 60 of 100 runs and the same in the rest
    const sometimes = (run: number) => [holds('lead', 0), grows('boss', run < 60 ? 14 : 10)];
    assert.deepEqual(effect(now, sometimes), { kind: 'shorter', from: ['lead'] }, '60 of 100 is not enough');
    const mostly = (run: number) => [holds('lead', 0), grows('boss', run < 61 ? 14 : 10)];
    assert.deepEqual(effect(now, mostly), { kind: 'moved', from: ['lead'], to: ['boss'] });
  },
);

await c.check(
  'the words for the queue say where it went, in the flow’s own words and the order a case meets them',
  () => {
    const [now, other] = [hundred(() => 100), hundred(() => 100)];
    const say = (e: Effect) => queueWords(e, other.flow);
    assert.equal(say({ kind: 'gone', from: ['lead', 'boss'] }), 'Cases no longer pile up in front of Lead and Boss.');
    assert.equal(say({ kind: 'shorter', from: ['lead'] }), 'The queue in front of Lead is shorter.');
    assert.equal(say({ kind: 'moved', from: ['lead'], to: ['boss'] }), 'The queue moves from Lead to Boss.');
    assert.equal(say({ kind: 'worse', to: ['boss'] }), 'The queue in front of Boss is longer.');
    assert.equal(say({ kind: 'none' }), '');
    assert.equal(effectOf(now, other).kind, 'none');
  },
);

await c.check('the columns are the process as it is now, each change on its own, and all of them together', () => {
  const t = trying([LOW, { kind: 'limit', person: 'legal', limit: { kind: 'handles', cases: 6, per: 'week' } }]);
  const variants = variantsOf(t);
  assert.deepEqual(
    variants.map(v => [v.id, v.kind, v.name]),
    [
      ['now', 'now', 'As it is now'],
      ['try-0', 'own', 'Low risk route'],
      ['try-1', 'own', 'Legal handles 6 a week'],
      ['all', 'all', 'All of them together'],
    ],
  );
  assert.equal(variants[1]?.said, t.trial.entries[0]?.what, 'a way sent on is named for its choice, and said in full');
  assert.equal(variants[2]?.was, 'Was 3 a week');
  assert.equal(variants[3]?.flow, t.trial.after.flow, 'all of them is the flow with every change made');
  assert.equal(trying([LOW]).trial.entries.length, 1);
  assert.deepEqual(
    variantsOf(trying([LOW])).map(v => v.id),
    ['now', 'try-0'],
    'one change has no column for all of them',
  );
});

await c.check('a change that can’t be made on its own says so and is only in the last column', () => {
  const share = { kind: 'share', step: 'assessment', choice: 'Low risk', of: 0.2 } as const;
  const variants = variantsOf(trying([LOW, share]));
  assert.deepEqual(
    variants.map(v => v.id),
    ['now', 'try-0', 'all'],
    'the share of a choice the first change makes has no column of its own',
  );
  assert.deepEqual(variants[2]?.apart, [
    { what: 'Low risk 20% of the time', why: 'has no choice “Low risk” at Assess the pilot' },
  ]);
  assert.deepEqual(variants[1]?.apart, []);
});

await c.check('a change that does nothing is in no column, and an earlier version is one, named by its label', () => {
  const nothing = { kind: 'skip', step: 'nowhere' } as const;
  assert.deepEqual(
    variantsOf(trying([nothing, LOW])).map(v => v.id),
    ['now', 'try-1'],
    'the panel lists it as left out',
  );
  const earlier = pilots();
  const t = trying([LOW], undefined, { label: 'Last week', flow: earlier });
  const variants = variantsOf(t);
  assert.deepEqual(
    variants.map(v => [v.id, v.kind, v.name]),
    [
      ['now', 'now', 'As it is now'],
      ['was', 'was', 'Last week'],
      ['try-0', 'own', 'Low risk route'],
    ],
  );
  assert.equal(variants[1]?.flow, earlier, 'the version’s own flow is run');
  assert.equal(variants[0]?.flow, t.built.flow, 'and as it is now is still the process as built');
});

await c.check('every column draws the same people in the same colours on one height, from the same run', () => {
  const now = hundred(
    i => 100 + i,
    () => [grows('lead', 8), holds('boss', 2)],
  );
  const other = hundred(
    i => 100 + i,
    () => [holds('lead', 1), grows('boss', 14)],
  );
  const plot = plotOf([now, other]);
  const people = [
    ['lead', 'Lead'],
    ['boss', 'Boss'],
  ];
  assert.deepEqual(
    plot.columns.map(col => col.map(l => [l.person, l.name])),
    [people, people],
    'the people whose line grows in some column, in both',
  );
  assert.equal(plot.columns[0]?.[0]?.colour, plot.columns[1]?.[0]?.colour);
  assert.equal(plot.columns[0]?.[1]?.colour, plot.columns[1]?.[1]?.colour);
  assert.notEqual(plot.columns[0]?.[0]?.colour, plot.columns[0]?.[1]?.colour);
  assert.ok(plot.top >= 14, `the height reaches the highest line of any column: ${plot.top}`);
  assert.deepEqual(plot.legend, plot.columns[0]);
  const waiting = plotOf([now, undefined]);
  assert.deepEqual(waiting.columns[1], [], 'a column whose runs are not done draws none');
});

c.done();
console.log('SIM COMPARE OK');
