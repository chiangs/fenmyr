// What sent a step's case back is told only when it held the case up, with no app. In a hand-made flow Pat drafts, checks and
// signs, and the check sends the draft back once. With the signing on any day the send-back holds the case up, and the draft
// is told what sent it back. With the signing on Wednesdays only the case reaches it on the same Wednesday whether it was sent
// back or not, so the send-back saved it nothing, the draft ran again all the same, and nothing says it sent the case back.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type GapFacts, gapFacts } from '../src/kit/process/views/gapFacts.ts';
import { runAll } from '../src/kit/process/views/tryRun.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

// the signing's `days` are the days it may start on, none for any day
const signing = (days: string[]): Flow =>
  readFlow({
    v: 1,
    name: 'Signing',
    actual: { from: 120, to: 168, cards: [] },
    people: [{ id: 'pat', name: 'Pat' }],
    fields: [],
    steps: [
      { id: 'draft', name: 'Draft', by: 'pat', takes: 2, days: [] },
      { id: 'check', name: 'Check', by: 'pat', takes: 2, days: [] },
      { id: 'sign', name: 'Sign', by: 'pat', takes: 2, days },
    ],
    moves: [
      { id: 'first', from: 'draft', to: 'check' },
      { id: 'again', from: 'check', to: 'draft', choice: 'Redo' },
      { id: 'fine', from: 'check', to: 'sign', choice: 'Fine' },
      { id: 'last', from: 'sign', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K', choices: { check: ['Redo', 'Fine'] } }],
  });

const factsFor = (flow: Flow): GapFacts | null => gapFacts(runAll(flow), flow);

await c.check(
  'with the signing on any day the send-back holds the case up, and the draft is told what sent it back',
  () => {
    const facts = factsFor(signing([])) ?? assert.fail('a gap with the signing on any day');
    assert.deepStrictEqual(
      facts.steps.map(s => [s.name, s.again]),
      [
        ['Draft', true],
        ['Check', true],
        ['Sign', false],
      ],
    );
    assert.deepStrictEqual(facts.steps[0]?.back, { by: 'Check', choice: 'Redo' });
    assert.ok(!('back' in (facts.steps[1] ?? {})), 'the check was not sent back to');
  },
);

await c.check(
  'with the signing on Wednesdays only the send-back saves nothing, so nothing says it sent the case back',
  () => {
    const facts = factsFor(signing(['wed'])) ?? assert.fail('a gap with the signing on Wednesdays');
    assert.deepStrictEqual(
      facts.steps.map(s => [s.name, s.again, 'back' in s]),
      [
        ['Draft', true, false],
        ['Check', true, false],
        ['Sign', false, false],
      ],
      'the draft and the check ran twice, and neither is told what sent it back',
    );
  },
);

c.done();
console.log('TIME GAP BACK OK');
