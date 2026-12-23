// When the office day is a row of its own in What this assumes, with no app: for everyone who is not a system and does a step,
// whatever the step says of work, since each step of theirs is done in their hours; it is listed apart from when cases come in,
// the panel tries it, and setting it moves the result. A flow of systems only has no one it is for, so it is said on the row of
// when they come in alone, with its control, and is never tried.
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
  // leave at 10 a week: Sam, Priya and Jo have no limit and none of their steps says it is some work, but each step of theirs
  // is done in their hours, so the hours cases follow are listed apart from when they come in and move the typical case
  const raw: Raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/leave.flow.json', 'utf8'));
  const { arrive: _gone, ...rest } = volume(10);
  const flow = readFlow({ ...raw, volume: rest });
  const rows = assumedOf(flow).rows;
  assert.deepStrictEqual(
    rows.filter(r => r.key.startsWith('hours:')),
    [
      {
        key: 'hours:',
        label: 'Sam, Priya and Jo',
        value: 'work 09:00 to 17:00',
        where: 'No card says when they work, so an office day',
        guess: true,
        edit: { kind: 'hours', person: '', name: 'Sam, Priya and Jo', from: 9, to: 17 },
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
  const wide: Flow = { ...flow, office: { from: 8, to: 18, cards: [], source: 'control' } };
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

c.done();
console.log('ARRIVE OFFICE OK');
