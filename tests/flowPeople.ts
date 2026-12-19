// A role with `people` in a simulation, worked out by hand: each person takes one case at a time and is busy for the step's
// work, the rest of the step's time is waiting that keeps nobody busy, a step with no work keeps them busy for all of it, a
// step with no work at all needs none of them, and a case's own time caps the work. One person with a case every 2 hours and
// 3 hours of work falls further behind with each case, and two keep up. No app runs.
import assert from 'node:assert';
import type { Hours } from '../src/kit/process/engine/flow.ts';
import { type SimResult, simulateCases } from '../src/kit/process/engine/simulate.ts';
import { checks } from './support/checks.ts';
import { madeAt, queueFlow } from './support/queueFlow.ts';

const c = checks();

const done = (from: string, to = 'done', more: object = {}) => ({ id: `${from}-${to}`, from, to, ...more });
const queue = (r: SimResult, person = 'desk') => {
  const q = r.queues.find(x => x.person === person);
  assert.ok(q, `${person} has a line`);
  return q;
};
const waited = (r: SimResult, person = 'desk') => r.cases.map(k => k.waited[person] ?? 0);
const hours = (r: SimResult) => r.cases.map(k => k.hours);
const every = (gap: Hours, n: number) => Array.from({ length: n }, (_, i) => madeAt(i + 1, i * gap));
const desk = (count: number) => ({ id: 'desk', name: 'Desk', people: { count, cards: ['n'] } });
// one step done by the desk, taking `takes` hours of which `work` are work (none: the step says none)
const oneStep = (count: number, takes: number, work?: number) =>
  queueFlow(
    [desk(count)],
    [{ id: 'do', name: 'Do', by: 'desk', takes, ...(work === undefined ? {} : { work }) }],
    [done('do')],
  );

await c.check('one person, a case every 2 hours and 3 hours of work: each waits an hour longer than the last', () => {
  const r = simulateCases(oneStep(1, 3, 3), every(2, 8), 1);
  assert.deepEqual(queue(r).begunAt, [0, 3, 6, 9, 12, 15, 18, 21], 'one begins as the one before is done');
  assert.deepEqual(waited(r), [0, 1, 2, 3, 4, 5, 6, 7], 'the line grows by an hour with each case');
  assert.deepEqual(hours(r), [3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(queue(r).doneAt, [3, 6, 9, 12, 15, 18, 21, 24], 'the person is busy for the work and no longer');
  assert.equal(queue(r).people, 1);
  assert.equal(queue(r).canTakePerWeek, 40, '120 working hours a week over 3 hours a case');
});

await c.check('two people with the same cases keep up, and nobody waits', () => {
  const r = simulateCases(oneStep(2, 3, 3), every(2, 8), 1);
  assert.deepEqual(queue(r).begunAt, [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.deepEqual(waited(r), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(hours(r), [3, 3, 3, 3, 3, 3, 3, 3]);
  assert.equal(queue(r).canTakePerWeek, 80);
});

await c.check('the rest of a step’s time is waiting: 2 hours of work in 2 days holds the person 2 hours', () => {
  const r = simulateCases(oneStep(1, 48, 2), every(0, 3), 1);
  assert.deepEqual(queue(r).begunAt, [0, 2, 4], 'the next case begins when the work of the one before is done');
  assert.deepEqual(queue(r).doneAt, [2, 4, 6]);
  assert.deepEqual(hours(r), [48, 50, 52], 'each case takes its 2 days from when it began');
});

await c.check('a step with no work keeps its person busy for all of its time', () => {
  const r = simulateCases(oneStep(1, 3), every(2, 4), 1);
  assert.deepEqual(queue(r).begunAt, [0, 3, 6, 9]);
  assert.deepEqual(waited(r), [0, 1, 2, 3]);
});

await c.check('a step that is no work needs none of the people: it starts when it is reached', () => {
  const flow = queueFlow(
    [desk(1)],
    [
      { id: 'order', name: 'Order the part', by: 'desk', takes: 48, work: 0 },
      { id: 'fit', name: 'Fit it', by: 'desk', takes: 3, work: 3 },
    ],
    [done('order', 'fit'), done('fit')],
  );
  const r = simulateCases(flow, every(0, 3), 1);
  assert.deepEqual(hours(r), [51, 54, 57], 'all three wait for the part at once, then the fitting one after another');
  assert.deepEqual(queue(r).reachedAt, [48, 48, 48], 'only the fitting waits in the line');
  assert.deepEqual(queue(r).begunAt, [48, 51, 54]);
});

await c.check('a case’s own time for a step caps the work in it', () => {
  const flow = oneStep(1, 6, 4);
  const r = simulateCases(flow, [madeAt(1, 0, { takes: { do: 1 } }), madeAt(2, 0)], 1);
  assert.deepEqual(queue(r).begunAt, [0, 1], 'case 1 takes an hour, so its person is busy for that hour');
  assert.deepEqual(hours(r), [1, 7]);
});

await c.check('the people work the role’s days: a case reached on a Saturday begins on Monday', () => {
  // hour 130 is Saturday 19:00, and the desk works round the clock on its days, so from Monday 00:00, hour 159
  const r = simulateCases(oneStep(1, 3, 3), [madeAt(1, 130)], 1);
  assert.deepEqual(queue(r).begunAt, [159]);
  assert.deepEqual(waited(r), [29]);
});

await c.check(
  'the one free longest takes the next case, and a person free at the hour a case comes takes it then',
  () => {
    const flow = queueFlow(
      [desk(2)],
      [{ id: 'do', name: 'Do', by: 'desk', takes: 5, work: 5 }],
      [done('do', 'done', { choice: 'out' }), done('do', 'do', { choice: 'again' })],
    );
    // case 1 goes round twice, so at hour 5 it comes back to a desk whose other person is still busy with case 2 until 6
    const r = simulateCases(
      flow,
      [
        madeAt(1, 0, { choices: { do: ['again', 'out'] } }),
        madeAt(2, 1, { choices: { do: ['out'] } }),
        madeAt(3, 2, { choices: { do: ['out'] } }),
      ],
      1,
    );
    assert.deepEqual(queue(r).begunAt, [0, 1, 5, 6], 'case 3 waits for the first free, case 1 then for the next');
    assert.deepEqual(waited(r), [1, 0, 3]);
  },
);

c.done();
console.log('FLOW PEOPLE OK');
