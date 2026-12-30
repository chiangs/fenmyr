// When the office day is a row of its own in What this assumes, with no app: for everyone who is not a system and does a step
// that begins in their hours, whatever the step says of work, since it is one that takes time and is not a wait, even one of a
// day or more; not for someone whose steps are all waits or take no time, which run on the clock. It is listed apart from when
// cases come in, the panel tries it, and setting it moves the result. A flow of systems only has no one it is for, so it is
// said on the row of when they come in alone, with its control, and is never tried.
import assert from 'node:assert';
import fs from 'node:fs';
import { assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { person, small, step, volume } from './support/arriveFlows.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';

const c = checks();
const must = <T>(x: T | undefined | null): T => x ?? assert.fail('nothing worked out');
const rowOf = (flow: Flow) => must(assumedOf(flow).rows.find(r => r.key === 'arrive'));

await c.check('the office day is a row of its own, and tried, for people whose steps say nothing of work', () => {
  // leave at 10 a week: Sam, Priya and Jo have no limit and none of their steps says it is some work, but each step of Priya's
  // and Jo's is done in their hours, and Sam's one step is the asking, which begins as it comes in (tests/arriveEntry.ts), so the hours cases follow are listed apart from when they come in and move the typical case
  const raw: Raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/leave.flow.json', 'utf8'));
  const { arrive: _gone, ...rest } = volume(10);
  const flow = readFlow({ ...raw, volume: rest });
  const rows = assumedOf(flow).rows;
  assert.deepStrictEqual(
    rows.filter(r => r.key.startsWith('hours:')),
    [
      {
        key: 'hours:',
        label: 'Priya and Jo',
        value: 'work 09:00 to 17:00',
        where: 'No card says when they work, so an office day',
        guess: true,
        edit: { kind: 'hours', person: '', name: 'Priya and Jo', from: 9, to: 17 },
      },
    ],
  );
  const arrive = rowOf(flow);
  assert.deepStrictEqual(
    [arrive.value, 'edit' in arrive],
    ['in the office day, Monday to Friday', false],
    'which is no longer said on the row of when they come in, with a control of its own there',
  );
  assert.ok(
    guessesOf(flow).some(t => t.key === 'hours:' && t.lower && t.higher),
    'the panel tries it',
  );
  // most of leave's steps take more than a day and run on the clock after a day's work of them, so a longer office day moves
  // the typical case less than it did: 49.1 to 45.9 hours with 07:00 to 19:00, where it was 41.8 to 33.5 hours
  const wide: Flow = { ...flow, office: { from: 7, to: 19, cards: [], source: 'control' } };
  const [was, now] = [flow, wide].map(f => must(doneAll(f)?.over.finished.typical?.middle));
  assert.ok(Math.abs(must(was) - must(now)) > 1, `a longer office day moves the typical case: ${was} to ${now}`);
});

await c.check('a flow whose only people are systems has the office day on the row of when they come in alone', () => {
  const flow = readFlow(
    small(
      [person('portal', { system: true }), person('bank', { system: true })],
      [step('submit', 'portal'), step('pay', 'bank')],
    ),
  );
  assert.ok(!assumedOf(flow).rows.some(r => r.key.startsWith('hours:')), 'no row of its own');
  assert.ok(!guessesOf(flow).some(t => t.key.startsWith('hours:')), 'and none tried');
  assert.deepStrictEqual(
    [rowOf(flow).value, rowOf(flow).edit],
    [
      'in the office day, 09:00 to 17:00, Monday to Friday',
      { kind: 'hours', person: '', name: 'The office day', from: 9, to: 17, office: true },
    ],
  );
  assert.deepStrictEqual(
    assumptions(flow).filter(a => a.kind === 'arrive'),
    [{ kind: 'arrive', value: 'office', cards: [], guess: true, office: true }],
  );
});

await c.check(
  'the office day a first person keeps is said on the row of when they come in, or of those who work in it',
  () => {
    const why = 'No card says when they come in, so';
    const office = (...more: string[]) => {
      const who = ['clerk', ...more];
      const flow = readFlow(
        small(
          who.map(p => person(p)),
          who.map(p => step(`do-${p}`, p)),
        ),
      );
      const row = rowOf(flow);
      return [row.value, row.where, assumedOf(flow).rows.some(r => r.key === 'hours:')];
    };
    assert.deepStrictEqual(
      office('boss'),
      ['in the office day, Monday to Friday', `${why} in the office day`, true],
      'a first person who keeps the office day gets the office day, whose hours are the row of those who work in it',
    );
    assert.deepStrictEqual(
      office(),
      ['in the office day, 09:00 to 17:00, Monday to Friday', `${why} in the office day`, false],
      'and says its hours itself when nobody else works in it',
    );
  },
);

// an order a system takes, then a supplier who is not a system and whose steps are `steps`, before a desk of one person with a
// 4-hour step
const suppliedBy = (steps: Raw[]): Flow =>
  readFlow(
    small(
      [person('shop', { system: true }), person('supplier'), person('desk', { people: { count: 1, cards: ['p'] } })],
      [step('order', 'shop', { takes: 0 }), ...steps, step('do', 'desk', { takes: 4 })],
    ),
  );
const officeFor = (flow: Flow): string[] | undefined =>
  assumptions(flow).flatMap(a => (a.kind === 'hours' && a.id === '' ? [a.people] : []))[0];
const wait = { takes: 336, work: 0, workSaid: { cards: ['w'] } };

await c.check('someone whose only step is a wait has no office day guessed for them, and none tried', () => {
  const flow = suppliedBy([step('wait', 'supplier', wait)]);
  assert.deepStrictEqual(officeFor(flow), ['desk']);
  assert.ok(!guessesOf(flow).some(t => t.key === 'hours:supplier'));
  assert.deepStrictEqual(
    officeFor(suppliedBy([step('none', 'supplier', { takes: 0 })])),
    ['desk'],
    'or one that takes no time',
  );
});

await c.check(
  'someone who does a wait and a step has the office day guessed, and so has one whose step is two weeks',
  () => {
    const both = suppliedBy([step('wait', 'supplier', wait), step('sign', 'supplier', { takes: 2 })]);
    assert.deepStrictEqual(officeFor(both), ['supplier', 'desk']);
    const long = suppliedBy([step('wait', 'supplier', { takes: 336 })]);
    assert.deepStrictEqual(
      officeFor(long),
      ['supplier', 'desk'],
      'it still begins in their hours, though it does not end in them',
    );
  },
);

await c.check('a role with people whose step is held for none of its hours is a wait, so no office day', () => {
  const flow = readFlow(
    small([person('supplier', { people: { count: 2, cards: ['p'] } })], [step('wait', 'supplier')]),
  );
  assert.deepStrictEqual(officeFor(flow), ['supplier']);
  const none: Flow = { ...flow, steps: flow.steps.map(s => ({ ...s, hold: 0 })) };
  assert.equal(officeFor(none), undefined, 'a step with its work written out as none begins at once');
});

c.done();
console.log('ARRIVE OFFICE OK');
