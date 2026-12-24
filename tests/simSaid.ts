// What Simulate sets beside its figures from the two real figures people give it, with no app: how long a case usually takes
// (the flow's `actual`), beside the typical time of the end the figures start at, and how many are in progress, beside how
// many the flow settles at once it has run long from empty. Each says how far apart the two are only when one is more than
// half as much again as the other (the typical time's whole range, for the first), so a right figure is never said to be off,
// on the boards where a run reads furthest from the long run.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { countSaid } from '../src/kit/process/views/simSaid.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { settlesOf } from './support/settlesOf.ts';
import { contractsRaw, work } from './support/simContracts.ts';
import type { Raw } from './support/simFlow.ts';
import { part, personOf, pilotsRaw } from './support/simPilots.ts';
import { claims, REVIEW, WEEK } from './support/simTailFlow.ts';

const c = checks();

const DAY = 24;
// what people said, in days: one number, or from one to another
const said = (from: number, to = from) => ({ actual: { from: from * DAY, to: to * DAY, cards: ['today'] } });

// a wait of two weeks for a supplier, then a desk of one person with 8 hours of work, 4 a week
const desk = (more: Raw = {}): Raw => ({
  v: 1,
  name: 'Desk',
  volume: { perWeek: 4, weeks: 26, one: 'case', many: 'cases', cards: ['vol'] },
  people: [
    { id: 'sup', name: 'Supplier', system: true },
    { id: 'desk', name: 'Desk', people: { count: 1, cards: ['p'] }, hours: { from: 9, to: 17, cards: ['h'] } },
  ],
  fields: [],
  steps: [
    {
      id: 'wait',
      name: 'Wait',
      by: 'sup',
      takes: 336,
      takesSaid: { cards: ['t1'] },
      work: 0,
      workSaid: { cards: ['w1'] },
      days: [],
    },
    {
      id: 'do',
      name: 'Do',
      by: 'desk',
      takes: 8,
      takesSaid: { cards: ['t'] },
      work: 8,
      workSaid: { cards: ['w'] },
      days: [],
    },
  ],
  moves: [
    { id: 'm0', from: 'wait', to: 'do' },
    { id: 'm', from: 'do', to: 'done' },
  ],
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'K' }],
  ...more,
});
// `raw` with `perWeek` cases coming in a week and `count` said to be in progress, by cards unless `cards` is left empty
const going = (raw: Raw, count: number, cards = ['ip'], perWeek?: number): Raw => ({
  ...raw,
  volume: { ...part(raw, 'volume'), ...(perWeek ? { perWeek } : {}), inProgress: { count, cards } },
});
// the desk with no wait before it, at 89% busy
const alone = (): Raw =>
  desk({
    steps: [
      {
        id: 'do',
        name: 'Do',
        by: 'desk',
        takes: 8,
        takesSaid: { cards: ['t'] },
        work: 8,
        workSaid: { cards: ['w'] },
        days: [],
      },
    ],
    moves: [{ id: 'm', from: 'do', to: 'done' }],
  });
// the repairs flow at 4 a week, where the fixer is 91% busy
const repairs = (): Raw => {
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8'));
  return { ...raw, volume: { ...raw.volume, perWeek: 4 } };
};
// the claims flow, a typical claim of which takes 2.7 days
const claimsAt = (more: Raw = {}): Flow => ({ ...claims(REVIEW, 3 * WEEK), ...more });

// what the typical time's card says beside its figure, for the end `end` (the default end when left out)
function typicalSaid(flow: Flow, end?: string | null): string[] {
  const done = doneAll(flow) ?? assert.fail('no runs');
  const card =
    figuresOf(done, end === undefined ? defaultEnd(done) : end)?.cards.find(k => k.id === 'typical') ??
    assert.fail(`no typical card for ${String(end)}`);
  return card.said ? [card.said.line, ...(card.said.gap ? [card.said.gap] : [])] : [];
}

await c.check('the typical time’s card says what people say a case usually takes', () => {
  assert.deepEqual(typicalSaid(readFlow(desk(said(14, 21)))), ['People say it usually takes 14 to 21 days.']);
  assert.deepEqual(typicalSaid(readFlow(contractsRaw(2, work(2)))), [], 'nothing when nobody said');
});

await c.check('a typical time more than half as much again under what people say is said to be missing waits', () => {
  assert.deepEqual(typicalSaid(claimsAt(said(7, 14))), [
    'People say it usually takes 7 to 14 days.',
    'That is at least 2.3 times as long as this model’s typical claim, so the model may be missing waits or steps.',
  ]);
  assert.deepEqual(typicalSaid(readFlow({ ...contractsRaw(2, work(2)), ...said(4) })), [
    'People say it usually takes 4 days.',
    'That is at least 1.8 times as long as this model’s typical contract, so the model may be missing waits or steps.',
  ]);
  assert.deepEqual(
    typicalSaid(readFlow({ ...contractsRaw(2, work(2)), ...said(3) })),
    ['People say it usually takes 3 days.'],
    'not when it is under half as much again',
  );
});

await c.check('a typical time more than half as much again over what people say is said to hold cases up', () => {
  assert.deepEqual(typicalSaid(readFlow(desk(said(7)))), [
    'People say it usually takes 7 days.',
    'This model’s typical case takes at least 2.4 times as long, so the model may hold cases up longer than the process does.',
  ]);
});

await c.check('what people say stands beside the end the figures start at until another is picked', () => {
  const flow = readFlow({ ...pilotsRaw(), ...said(50, 70) });
  assert.deepEqual(typicalSaid(flow), ['People say it usually takes 50 to 70 days.'], 'beside the default end');
  assert.deepEqual(typicalSaid(flow, 'declined'), [], 'not beside another');
});

await c.check('a figure that is right for the model is not said to be off, even near a role’s full load', () => {
  // the long run of repairs at 4 a week takes 19.9 days in the middle, where 12 weeks of runs put a typical repair at 3 to
  // 13.9 days, so 20 days is 1.44 times the range's top: the furthest a right figure read from the runs on the boards measured
  assert.deepEqual(typicalSaid(readFlow({ ...repairs(), ...said(20) })), ['People say it usually takes 20 days.']);
  // and the middle of each board's long run, which a person who knows the process could say
  for (const [name, raw, days] of [
    ['desk after a wait', desk(), 23.6],
    ['desk alone', alone(), 7.4],
    ['contracts', contractsRaw(2, work(2)), 2],
  ] as const)
    assert.equal(typicalSaid(readFlow({ ...raw, ...said(days) })).length, 1, `${name}: ${days} days`);
  assert.equal(typicalSaid(claimsAt(said(2.7))).length, 1, 'claims: 2.7 days');
});

// what the line under the count says, the line and the gap, once the guess panel's work has found what the flow settles at
function countLines(raw: Raw): string[] {
  const done = doneAll(readFlow(raw)) ?? assert.fail('no runs');
  const said = countSaid(done, settlesOf(done));
  return said ? [said.line, ...(said.gap ? [said.gap] : [])] : [];
}

await c.check(
  'a count people said in progress stands beside how many the flow settles at in progress once it has run long from empty',
  () => {
    assert.deepEqual(countLines(going(desk(), 15)), [
      'People say about 15 cases are in progress. Started empty and left to run, this model settles at about 13.',
    ]);
    assert.deepEqual(countLines(going(desk(), 15, [])), [], 'nothing for a count nobody said');
    assert.deepEqual(countLines(desk()), [], 'nor for none');
  },
);

await c.check(
  'a count more than half as much again as the flow settles at is said to be far fewer, and one under, far more',
  () => {
    assert.deepEqual(countLines(going(desk(), 22, ['ip'], 3.58)), [
      'People say about 22 cases are in progress. Started empty and left to run, this model settles at about 10.',
      'That is far fewer, so the model may get through cases faster than the process does or bring fewer in, or the process has fallen behind.',
    ]);
    assert.deepEqual(countLines(going(desk(), 6)), [
      'People say about 6 cases are in progress. Started empty and left to run, this model settles at about 13.',
      'That is far more, so the model may take longer over cases than the process does or bring more in.',
    ]);
  },
);

await c.check(
  'a count at what the model holds in the long run is not said to be off, even near a role’s full load',
  () => {
    // each count is what the model holds in the long run, by Little's law: 15 after the wait, 6 at a desk of one person 89%
    // busy with no wait before it, 19 at repairs at 4 a week, where the fixer is 91% busy, and 12 for pilots with Legal at 6 a
    // week and the board at up to 20, so that no line grows
    const steady = pilotsRaw();
    Object.assign(part(personOf(steady, 'legal'), 'handles'), { cases: 6 });
    Object.assign(part(personOf(steady, 'board'), 'meets'), { upTo: 20 });
    for (const [name, raw] of [
      ['desk after a wait', going(desk(), 15)],
      ['desk alone', going(alone(), 6)],
      ['repairs', going(repairs(), 19)],
      ['pilots', going(steady, 12)],
    ] as const)
      assert.equal(countLines(raw).length, 1, `${name}: ${countLines(raw).join(' ')}`);
  },
);

await c.check('a count a case or so from the model’s is not said to be off, even at many times as many', () => {
  const [line, gap] = countLines(going(alone(), 2, ['ip'], 1));
  assert.match(
    line ?? '',
    /^People say about 2 cases are in progress\. Started empty and left to run, this model settles at about [01]\./,
  );
  assert.equal(gap, undefined);
});

c.done();
