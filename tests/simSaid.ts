// What Simulate sets beside its typical time from what people say a case usually takes (the flow's `actual`), with no app: it
// stands beside the typical time of the end the figures start at, and says how far apart the two are only when the model's
// range is wholly more than half as much again quicker or slower than what people said, so a right figure is never said to be
// off, on the boards where a run reads furthest from the long run.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw, work } from './support/simContracts.ts';
import type { Raw } from './support/simFlow.ts';
import { pilotsRaw } from './support/simPilots.ts';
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
// the claims flow, a typical claim of which takes 2.2 days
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
    'That is at least 2.9 times as long as this model’s typical claim, so the model may be missing waits or steps.',
  ]);
  assert.deepEqual(typicalSaid(readFlow({ ...contractsRaw(2, work(2)), ...said(4) })), [
    'People say it usually takes 4 days.',
    'That is at least 1.6 times as long as this model’s typical contract, so the model may be missing waits or steps.',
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
    'This model’s typical case takes at least 2.5 times as long, so the model may hold cases up longer than the process does.',
  ]);
});

await c.check('what people say stands beside the end the figures start at until another is picked', () => {
  const flow = readFlow({ ...pilotsRaw(), ...said(50, 70) });
  assert.deepEqual(typicalSaid(flow), ['People say it usually takes 50 to 70 days.'], 'beside the default end');
  assert.deepEqual(typicalSaid(flow, 'declined'), [], 'not beside another');
});

await c.check('a figure that is right for the model is not said to be off, even near a role’s full load', () => {
  // the long run of repairs at 4 a week takes 19.9 days in the middle, where 12 weeks of runs put a typical repair at 3.2 to
  // 13.5 days, so 20 days is 1.48 times the range's top: the furthest a right figure read from the runs on the boards measured
  assert.deepEqual(typicalSaid(readFlow({ ...repairs(), ...said(20) })), ['People say it usually takes 20 days.']);
  // and the middle of each board's long run, which a person who knows the process could say
  for (const [name, raw, days] of [
    ['desk after a wait', desk(), 23.6],
    ['desk alone', alone(), 7.4],
    ['contracts', contractsRaw(2, work(2)), 2.3],
  ] as const)
    assert.equal(typicalSaid(readFlow({ ...raw, ...said(days) })).length, 1, `${name}: ${days} days`);
  assert.equal(typicalSaid(claimsAt(said(2.2))).length, 1, 'claims: 2.2 days');
});

c.done();
