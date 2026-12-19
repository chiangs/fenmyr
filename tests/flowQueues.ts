// The queues of a simulation, worked out by hand so that each number can be read off the rules: a role that begins 2 a week
// with 5 cases at once, a role with two steps, a weekend in the middle, a meeting every 2 weeks for up to 2, a case that
// comes back, a join before a limited step, a step that may not begin that day, and two cases at one hour. A step waiting
// for its person has not started. No app runs.
import assert from 'node:assert';
import { letGo, nextAt, occurNext, start, waitingFor } from '../src/kit/process/engine/run.ts';
import { type SimResult, simulateCases } from '../src/kit/process/engine/simulate.ts';
import { checks } from './support/checks.ts';
import { madeAt, queueFlow } from './support/queueFlow.ts';

const c = checks();

const done = (from: string, to = 'done', more: object = {}) => ({ id: `${from}-${to}`, from, to, ...more });
const waited = (r: SimResult, person: string) => r.cases.map(k => k.waited[person]);
const begun = (r: SimResult, person: string) => r.queues.find(q => q.person === person)?.begunAt;
const hours = (r: SimResult) => r.cases.map(k => k.hours);
const nobody = { id: 'p', name: 'P' };
const desk = (handles: object, more: object = {}) => ({ id: 'desk', name: 'Desk', handles, ...more });
// queueFlow's people work round the clock; these work an office day, as a person does when nobody says, so that the days
// and the 09:00 they begin at are what is tested
const office = { hours: { from: 9, to: 17, cards: ['hours'] } };
const cases = (...at: number[]) => at.map((h, i) => madeAt(i + 1, h));

await c.check('a role that begins 2 a week with 5 cases at once begins one every 2 and a half working days', () => {
  const flow = queueFlow(
    [desk({ cases: 2, per: 'week' })],
    [{ id: 'do', name: 'Do', by: 'desk', takes: 1 }],
    [done('do')],
  );
  const r = simulateCases(flow, [...cases(0, 0, 0, 0, 0), madeAt(6, 1000)], 3);
  // 60 working hours between begins: Monday 09:00, Wednesday 21:00, Monday 09:00, Thursday 21:00, Monday 09:00; a role
  // that has been idle by the time a case comes in begins at once
  assert.deepEqual(begun(r, 'desk'), [0, 60, 168, 228, 336, 1000]);
  assert.deepEqual(waited(r, 'desk'), [0, 60, 168, 228, 336, 0]);
  assert.deepEqual(hours(r), [1, 61, 169, 229, 337, 1]);
  const q = r.queues[0];
  assert.deepEqual(q?.waiting, [0, 3, 1, 0], 'at the end of weeks 0 to 3');
  assert.equal(q?.canTakePerWeek, 2);
  assert.equal(q?.waitingAtLast, 0, 'when the last case came in, the others had all begun');
});

await c.check('a role begins 3 a day 8 hours apart, and the limit is the role’s, across all its steps', () => {
  const three = queueFlow(
    [desk({ cases: 3, per: 'day' })],
    [{ id: 'do', name: 'Do', by: 'desk', takes: 1 }],
    [done('do')],
  );
  const r = simulateCases(three, cases(0, 0, 0, 0), 1);
  assert.deepEqual(begun(r, 'desk'), [0, 8, 16, 24]);
  assert.equal(r.queues[0]?.canTakePerWeek, 15, '3 a day on the 5 days it works');
  // two steps of one person: 1 a day is 24 working hours between begins whichever step it is
  const two = queueFlow(
    [desk({ cases: 1, per: 'day' }), nobody],
    [
      { id: 'a', name: 'A', by: 'desk', takes: 2 },
      { id: 'b', name: 'B', by: 'desk', takes: 2 },
    ],
    [done('a', 'b'), done('b')],
  );
  const s = simulateCases(two, cases(0, 0), 1);
  // case 1 begins a at 0 and b waits from 2; case 2 has waited since 0, so it begins a at 24 before case 1's b at 48
  assert.deepEqual(begun(s, 'desk'), [0, 24, 48, 72]);
  assert.deepEqual(waited(s, 'desk'), [46, 70], 'case 1 waited 0 and 46, case 2 24 and 46');
  assert.deepEqual(hours(s), [50, 74]);
  assert.deepEqual(
    s.cases.map(k => k.path),
    [
      ['a', 'b'],
      ['a', 'b'],
    ],
  );
});

await c.check('a weekend in the middle takes none of a role’s time, and a step reached on one begins on Monday', () => {
  const flow = queueFlow(
    [desk({ cases: 1, per: 'day' }, office)],
    [{ id: 'do', name: 'Do', by: 'desk', takes: 1 }],
    [done('do')],
  );
  // hour 100 is Friday 13:00: the next begin is 8 working hours on, Monday 13:00, and the next Tuesday 13:00
  assert.deepEqual(begun(simulateCases(flow, cases(100, 100, 100), 1), 'desk'), [100, 172, 196]);
  // hour 130 is Saturday 19:00
  assert.deepEqual(begun(simulateCases(flow, cases(130), 1), 'desk'), [168]);
});

await c.check('a meeting every 2 weeks takes up to 2 waiting at 09:00, the first 2 weeks in, and the rest wait', () => {
  const board = (days: string[] = [], meets: object = { everyWeeks: 2, upTo: 2 }) =>
    queueFlow(
      [{ id: 'board', name: 'Board', meets, ...office }],
      [{ id: 'decide', name: 'Decide', by: 'board', takes: 1, days }],
      [done('decide')],
    );
  const r = simulateCases(board(), [...cases(0, 0, 0, 0, 0), madeAt(6, 400)], 1);
  assert.deepEqual(begun(r, 'board'), [336, 336, 672, 672, 1008, 1008]);
  assert.deepEqual(waited(r, 'board'), [336, 336, 672, 672, 1008, 608]);
  assert.equal(r.queues[0]?.canTakePerWeek, 1, '2 every 2 weeks');
  // on the first day its steps allow: Tuesday, every week, 2 at a time
  const tuesday = simulateCases(board(['tue', 'thu'], { everyWeeks: 1, upTo: 2 }), cases(0, 0, 0), 1);
  assert.deepEqual(begun(tuesday, 'board'), [192, 192, 360]);
});

await c.check('a case that comes back counts again, and waits for its turn as the others do', () => {
  const flow = queueFlow(
    [desk({ cases: 1, per: 'day' })],
    [{ id: 'review', name: 'Review', by: 'desk', takes: 2 }],
    [done('review', 'review', { choice: 'again' }), done('review', 'done', { choice: 'ok' })],
  );
  const again = (n: number, at: number) => madeAt(n, at, { choices: { review: ['again', 'ok'] } });
  const alone = simulateCases(flow, [again(1, 0)], 1);
  assert.deepEqual(begun(alone, 'desk'), [0, 24], 'the second visit waits for a begin 24 hours after the first');
  assert.deepEqual([waited(alone, 'desk'), hours(alone)], [[22], [26]]);
  assert.deepEqual(alone.cases[0]?.path, ['review', 'review']);
  const crowded = simulateCases(flow, [again(1, 0), madeAt(2, 0, { choices: { review: ['ok'] } })], 1);
  // case 2 has waited since 0, case 1's second visit since 2
  assert.deepEqual(begun(crowded, 'desk'), [0, 24, 48]);
  assert.deepEqual(waited(crowded, 'desk'), [46, 24]);
});

await c.check('a join is let go as it is today and then waits in the line, from the hour it was let go', () => {
  const flow = queueFlow(
    [nobody, desk({ cases: 1, per: 'day' })],
    [
      { id: 'fork', name: 'Fork', by: 'p', takes: 1 },
      { id: 'a', name: 'A', by: 'p', takes: 5 },
      { id: 'b', name: 'B', by: 'p', takes: 10 },
      { id: 'merge', name: 'Merge', by: 'desk', takes: 1, join: 'all' },
    ],
    [{ id: 'fork-ab', from: 'fork', to: ['a', 'b'] }, done('a', 'merge'), done('b', 'merge'), done('merge')],
  );
  const r = simulateCases(flow, cases(0, 0), 1);
  // the join is let go at 11, when b is done, though a was done at 6
  assert.deepEqual(begun(r, 'desk'), [11, 35]);
  assert.deepEqual(waited(r, 'desk'), [0, 24]);
  assert.deepEqual(hours(r), [12, 36]);
});

await c.check(
  'a step that may not begin that day doesn’t hold up the others, and a role works the days its steps name',
  () => {
    const flow = queueFlow(
      [nobody, desk({ cases: 2, per: 'day' }, office)],
      [
        { id: 'in', name: 'In', by: 'p', takes: 0 },
        { id: 's1', name: 'S1', by: 'desk', takes: 1, days: ['mon'] },
        { id: 's2', name: 'S2', by: 'desk', takes: 1, days: ['tue'] },
      ],
      [done('in', 's1', { choice: 's1' }), done('in', 's2', { choice: 's2' }), done('s1'), done('s2')],
    );
    const pick = (n: number, step: string) => madeAt(n, 0, { choices: { in: [step] } });
    const r = simulateCases(flow, [pick(1, 's2'), pick(2, 's1')], 1);
    // case 1 is first in the line, but its step is for Tuesday, so case 2's, for Monday, begins first
    assert.deepEqual(begun(r, 'desk'), [0, 24]);
    assert.deepEqual(waited(r, 'desk'), [24, 0]);
    assert.equal(r.queues[0]?.canTakePerWeek, 4, '2 a day on the 2 days it works');
  },
);

await c.check(
  'first come, first served by the hour the step was reached, and at one hour the case that started first',
  () => {
    const flow = queueFlow(
      [nobody, desk({ cases: 1, per: 'day' })],
      [
        { id: 'pre', name: 'Pre', by: 'p', takes: 10 },
        { id: 'do', name: 'Do', by: 'desk', takes: 1 },
      ],
      [done('pre', 'do'), done('do')],
    );
    // case 1 starts first but reaches the desk at 20, case 2 starts later and reaches it at 10
    const late = simulateCases(flow, [madeAt(1, 0, { takes: { pre: 20 } }), madeAt(2, 5, { takes: { pre: 5 } })], 1);
    assert.deepEqual(
      waited(late, 'desk'),
      [14, 0],
      'case 2 begins at 10, and case 1 at 34 though it reached the desk first by start',
    );
    // both reach it at 10, and the one that started at 0 goes before the one that started at 5
    const tie = simulateCases(flow, [madeAt(1, 0), madeAt(2, 5, { takes: { pre: 5 } })], 1);
    assert.deepEqual(waited(tie, 'desk'), [0, 24]);
  },
);

await c.check('a step waiting for its person has not started: no message, reminder or time until it is let go', () => {
  const flow = queueFlow(
    [desk({ cases: 1, per: 'day' })],
    [{ id: 'do', name: 'Do', by: 'desk', takes: 6 }],
    [done('do')],
    {
      reminders: [{ id: 'chase', at: 'do', after: 4, send: 'ping' }],
      messages: [
        { id: 'hello', to: 'desk', via: 'email', on: { enter: 'do' }, subject: 'Hello', text: 'Hello' },
        { id: 'ping', to: 'desk', via: 'email', on: { reminder: 'chase' }, subject: 'Still', text: '{waited}' },
      ],
      cases: [{ id: 'k', name: 'K' }],
    },
  );
  const kase = flow.cases[0];
  assert.ok(kase);
  const w = start(flow, kase, { limited: new Set(['desk']) });
  assert.deepEqual(waitingFor(w), [{ step: 'do', visit: 1, since: 0 }]);
  assert.equal(nextAt(w), undefined, 'nothing is due while it waits');
  assert.deepEqual(w.events, [], 'no start, no message, no reminder');
  assert.equal(w.done, false);
  letGo(w, 'do', 1, 50);
  assert.deepEqual(waitingFor(w), []);
  assert.equal(nextAt(w), 54, 'its reminder counts from when it starts, 4 hours on');
  for (let at = nextAt(w); at !== undefined; at = nextAt(w)) occurNext(w);
  assert.deepEqual(
    w.events.map(e => `${e.kind}@${e.at}`),
    ['start@50', 'message@50', 'reminder@54', 'message@54', 'finish@56', 'move@56', 'end@56'],
  );
  assert.equal(w.done, true);
  assert.equal(w.at, 56, 'its time of 6 hours runs from when it started');
});

c.done();
