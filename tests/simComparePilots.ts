// Simulate's changes side by side on the AI pilot ideas flow with the real engine: Legal handling 6 a week moves the queue to
// the Governance board and is no clear difference in time; sending fewer ideas back makes the wait longer, since 10 more ideas
// get through; half of the passed-on ideas going straight to Pilot approved removes the queue and is faster in every run;
// starting Legal right after the assessment is no clear difference and leaves the queues alone, so it goes in the line under the
// columns (and the headline then says no change makes a clear difference); the Governance board meeting every 5 weeks for up
// to 13 wins 77 of 100 pairs, by too little to be clearly faster. Every column meets the same ideas at the same hours, which is what makes the difference the
// change.
import assert from 'node:assert';
import type { Try } from '../src/kit/process/engine/tries.ts';
import { columnFigures } from '../src/kit/process/views/simColumnFigures.ts';
import type { Done } from '../src/kit/process/views/simDone.ts';
import { CLEAR_SAVING, pairOf } from '../src/kit/process/views/simPaired.ts';
import { queueWords } from '../src/kit/process/views/simQueue.ts';
import { checks } from './support/checks.ts';
import { type Columns, columns, LEGAL, LOW, SENT_BACK, SOONER } from './support/simChanges.ts';

const c = checks();
const need = (d: Done | undefined): Done => d ?? assert.fail('no runs');
// the board meeting a little more often for a little less, which takes in 2.6 a week and not 2.5
const BOARD: Try = { kind: 'limit', person: 'board', limit: { kind: 'meets', everyWeeks: 5, upTo: 13 } };
const all = columns([LEGAL, SENT_BACK, LOW]);
const column = (name: string, from: Columns = all) => {
  const i = from.variants.findIndex(v => v.name === name);
  const j = from.judged.find(x => x.variant.name === name);
  const done = from.dones[i];
  if (!j || !done) assert.fail(`no column ${name}`);
  return { j, done, figures: columnFigures(done, from.end, from.now), queue: queueWords(j.effect, done.flow) };
};

await c.check('the page starts on the end that takes longest, and the process as it is now is 8.7 weeks', () => {
  assert.equal(all.end, 'approved');
  const times = columnFigures(all.now, all.end).times;
  assert.deepEqual(times && { range: times.range, middle: times.middle, slow: times.slow }, {
    range: '6.4 to 11.6 weeks',
    middle: '8.7 weeks in the middle run',
    slow: '11.8 weeks',
  });
  assert.equal(
    times?.dots?.words,
    '20 dots, each 1 in 20 ideas of the 100 runs: from 2.8 to 16.8 weeks, half of them within 8.7 weeks, against a target of 6 weeks.',
  );
  assert.deepEqual(
    all.variants.map(v => v.name),
    [
      'As it is now',
      'Legal handles 6 a week',
      'Send back for detail 15% of the time',
      'Low risk route',
      'All of them together',
    ],
  );
});

await c.check('Legal handling 6 a week moves the queue to the Governance board, and the time is no clearer', () => {
  const legal = column('Legal handles 6 a week');
  assert.deepEqual(legal.j.effect, { kind: 'moved', from: ['legal'], to: ['board'] });
  assert.equal(legal.queue, 'The queue moves from Legal to Governance board.');
  assert.equal(legal.j.sure.words, 'No clear difference');
  assert.equal(legal.figures.times?.range, '6 to 11.4 weeks');
  assert.equal(legal.figures.times?.middle, '8.6 weeks in the middle run');
  assert.equal(legal.figures.reach, '67 of about 119 ideas end at Pilot approved, the same number as now');
});

await c.check('sending fewer back makes it worse: slower, with 10 more ideas getting through', () => {
  const back = column('Send back for detail 15% of the time');
  assert.equal(back.j.sure.words, 'Slower in 89 of 100 runs of this model');
  assert.equal(back.figures.times?.range, '7.7 to 14.4 weeks');
  assert.equal(back.figures.times?.middle, '10.9 weeks in the middle run');
  assert.equal(back.figures.reach, '77 of about 119 ideas end at Pilot approved, 10 more than now');
  assert.deepEqual(back.j.effect, { kind: 'worse', to: ['legal'] });
  assert.equal(back.queue, 'The queue in front of Legal is longer.');
});

await c.check(
  'half of the passed-on ideas going straight to Pilot approved removes the queue and shortens it most',
  () => {
    const low = column('Low risk route');
    assert.equal(low.j.sure.words, 'Faster in 100 of 100 runs of this model');
    assert.deepEqual(low.j.effect, { kind: 'gone', from: ['legal', 'board'] });
    assert.equal(low.queue, 'Ideas no longer pile up in front of Legal and Governance board.');
    assert.equal(low.figures.times?.range, '6.2 to 13.8 days');
    assert.equal(low.figures.times?.middle, '9.9 days in the middle run');
    assert.equal(low.figures.target?.value, '100%');
    assert.equal(
      low.figures.reach,
      '67 of about 119 ideas end at Pilot approved, the same number as now',
      'the ideas that go straight there are counted at that end, and no fewer reach it',
    );
    const own = all.judged.filter(j => j.variant.kind === 'own' && j.typical !== undefined);
    const quickest = own.toSorted((a, b) => (a.typical?.middle ?? 0) - (b.typical?.middle ?? 0))[0];
    assert.equal(quickest?.variant.name, 'Low risk route');
    assert.equal(all.headline.best, 'try-2');
  },
);

await c.check(
  'starting Legal right after the assessment is no clear difference and leaves the queues as they were',
  () => {
    const alone = columns([SOONER]);
    const sooner = column('Start Review it for legal right after Assess the pilot', alone);
    assert.equal(sooner.j.sure.words, 'No clear difference');
    assert.deepEqual(sooner.j.effect, { kind: 'none' });
    assert.equal(sooner.figures.times?.middle, '8.5 weeks in the middle run');
    assert.equal(
      alone.headline.text,
      '“Start Review it for legal right after Assess the pilot” makes no clear difference to how long ideas take.',
    );
  },
);

await c.check(
  'all of them together is the quickest, and the headline names the change that moves a queue first',
  () => {
    const together = column('All of them together');
    assert.equal(together.j.sure.words, 'Faster in 100 of 100 runs of this model');
    assert.equal(together.figures.times?.range, '4.9 to 12 days');
    assert.equal(together.figures.reach, '77 of about 119 ideas end at Pilot approved, 10 more than now');
    assert.equal(
      all.headline.text,
      '“Legal handles 6 a week” moves the queue to Governance board. “Low risk route” removes it. “Low risk route” is the fastest of 3 changes tried. It saves 5 to 10 weeks in 8 in 10 runs.',
    );
  },
);

await c.check('with only Legal handling 6 a week the headline says the queue moved and that time is no clearer', () => {
  const legal = columns([LEGAL]);
  assert.equal(
    legal.headline.text,
    '“Legal handles 6 a week” moves the queue to Governance board. It makes no clear difference to how long ideas take.',
  );
  assert.equal(legal.headline.best, undefined, 'and none is the best');
});

await c.check(
  'the Governance board meeting every 5 weeks for up to 13 wins 77 of 100 pairs by too little to be clearly faster',
  () => {
    const board = columns([BOARD]);
    const j = board.judged[0] ?? assert.fail('no column');
    const p = pairOf(board.now, need(board.dones[1]), board.end);
    assert.deepEqual([p.faster, p.slower, p.runs], [77, 22, 100], 'it wins more than 6 in 10');
    const share = (p.saved?.middle ?? 0) / (p.middleWas ?? 1);
    assert.ok(share > 0 && share < CLEAR_SAVING, `but the middle pair saves ${share}`);
    assert.equal(j.sure.words, 'No clear difference');
    assert.equal(
      board.headline.text,
      '“Governance board meets every 5 weeks and takes up to 13” makes no clear difference to how long ideas take.',
      'it does not say it shortens the queue',
    );
  },
);

await c.check('every column meets the same ideas at the same hours, so only the change differs', () => {
  for (const run of [0, 1, 50, 99]) {
    const starts = (i: number) => all.dones[i]?.results[run]?.cases.map(k => `${k.name} ${k.start}`);
    for (let i = 1; i < all.dones.length; i++) assert.deepEqual(starts(i), starts(0), `run ${run}, column ${i}`);
  }
  // and in the column that sends some ideas another way, an idea that never reached Security did what it did, and some went round it
  const lowAt = all.variants.findIndex(v => v.name === 'Low risk route');
  let round = 0;
  for (const run of [0, 1, 2]) {
    const was = all.now.results[run]?.cases ?? [];
    const low = all.dones[lowAt]?.results[run]?.cases ?? [];
    for (const [n, k] of was.entries()) {
      if (!k.path.includes('security')) assert.deepEqual(low[n]?.path, k.path, `run ${run}, ${k.name}`);
      else if (!low[n]?.path.includes('security')) round++;
    }
  }
  assert.ok(round > 0, 'some of the ideas that went through Security go straight to the end');
});

c.done();
console.log('SIM COMPARE PILOTS OK');
