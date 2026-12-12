// What the Start a step sooner form offers, with no app: the steps that can start sooner after at least one other, and for a
// step the steps it may start right after, earliest first, both worked out by asking the engine (soonerFlow) so that every
// pair offered is one applyTries accepts. A step nothing reaches is not offered, a flow where none can has no list, and the
// words under the form say what runs alongside what and what then waits for both. On the onboarding, clearance and expense
// flows, the leave flow, and a flow with an optional path and one where the only path to a step was turned off.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { applyTries } from '../src/kit/process/engine/tries.ts';
import { soonerAfter, soonerSteps, soonerWords } from '../src/kit/process/views/tryOptions.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { move, step, tiny } from './support/tinyFlow.ts';

const fixture = (name: string): Flow =>
  readFlow(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const [onboarding, clearance, expense, leave] = ['onboarding', 'clearance', 'expense', 'leave'].map(fixture);
if (!onboarding || !clearance || !expense || !leave) assert.fail('a fixture is missing');

// a flow with a path taken only by choice, and a step that decides where the case goes
const optional = tiny({
  steps: [step('a', 1), step('b', 1), step('c', 1), step('d', 1)],
  ends: [{ id: 'end', name: 'End' }],
  moves: [
    move('a', 'b'),
    move('b', 'd', { id: 'b-d-fast', choice: 'Fast track', optional: true }),
    move('b', 'c'),
    move('c', 'd'),
    move('d', 'end'),
  ],
});
// nothing to start sooner: each step follows the one before it directly
const line = tiny({
  steps: [step('a', 1), step('b', 1)],
  ends: [{ id: 'end', name: 'End' }],
  moves: [move('a', 'b'), move('b', 'end')],
});

const ids = (picks: { value: string }[]) => picks.map(p => p.value);
const lists = (flow: Flow) =>
  Object.fromEntries(soonerSteps(flow).map(s => [s.value, ids(soonerAfter(flow, s.value))]));

const c = checks();

await c.check(
  'on onboarding, each step that can start sooner is offered with the steps before it, earliest first',
  () => {
    assert.deepEqual(lists(onboarding), {
      details: ['request'],
      list: ['request'],
      link: ['request', 'account', 'list'],
      'account-b': ['request', 'account', 'list'],
      'portal-b': ['request', 'account', 'list', 'portal-a'],
      hardware: ['request', 'account', 'list', 'portal-a', 'account-b'],
      access: ['request', 'account', 'list', 'portal-a', 'account-b', 'portal-b'],
    });
  },
);

await c.check('the steps that would change more than when they start come last', () => {
  // Answer missing details and Find the right training link are done only when something is wrong, and Switch on access waits
  assert.deepEqual(ids(soonerSteps(onboarding)), [
    'list',
    'account-b',
    'portal-b',
    'hardware',
    'details',
    'link',
    'access',
  ]);
  // with the hardware running beside the account, every case still does the steps after the account
  const moved = applyTries(onboarding, [{ kind: 'sooner', step: 'hardware', after: 'request' }]).flow;
  assert.deepEqual(ids(soonerSteps(moved)), ['list', 'account-b', 'portal-b', 'details', 'link', 'access']);
});

await c.check('a step that decides where the case goes, or is the first, is not offered', () => {
  const offered = ids(soonerSteps(onboarding));
  for (const never of ['request', 'account', 'portal-a'])
    assert.ok(!offered.includes(never), `${never} is not offered`);
  assert.deepEqual(
    lists(optional),
    { c: ['a'], d: ['a', 'b', 'c'] },
    'b chooses between two paths, so it is not offered',
  );
});

await c.check('clearance and expense offer what the engine accepts, and no step is offered after itself', () => {
  assert.deepEqual(Object.keys(lists(clearance)), [
    'questionnaire',
    'open',
    'records-check',
    'reference-1',
    'reference-2',
    'brief',
  ]);
  assert.deepEqual(lists(expense), { pay: ['submit', 'approve', 'finance'] });
  assert.deepEqual(lists(leave), { record: ['ask'], calendar: ['ask', 'decide'] });
  for (const flow of [onboarding, clearance, expense, leave, optional])
    for (const [step, after] of Object.entries(lists(flow))) assert.ok(!after.includes(step), `${step} after itself`);
});

await c.check('every pair the form offers is one applyTries accepts, and a pair it leaves out is not offered', () => {
  for (const flow of [onboarding, clearance, expense, leave, optional]) {
    let offered = 0;
    for (const a of flow.steps)
      for (const b of flow.steps) {
        const got = applyTries(flow, [{ kind: 'sooner', step: a.id, after: b.id }]);
        const listed = ids(soonerAfter(flow, a.id)).includes(b.id);
        if (listed) offered++;
        assert.deepEqual(
          listed,
          got.ignored.length === 0,
          `${a.id} after ${b.id}: ${got.ignored[0]?.why ?? 'accepted'}`,
        );
      }
    assert.ok(offered > 0, `${flow.name} offers something`);
  }
});

await c.check('a flow where none can start sooner has no list', () => {
  assert.deepEqual(soonerSteps(line), []);
  assert.deepEqual(soonerAfter(line, 'b'), []);
  assert.deepEqual(soonerAfter(onboarding, 'nowhere'), []);
});

await c.check('a step the only path to which was turned off is not offered, nor offered to follow', () => {
  const off = applyTries(onboarding, [{ kind: 'off', move: 'account-details' }]).flow;
  assert.ok(ids(soonerSteps(onboarding)).includes('details'));
  assert.ok(!ids(soonerSteps(off)).includes('details'), 'nothing reaches Answer missing details now');
  assert.deepEqual(soonerAfter(off, 'details'), []);
  for (const after of Object.values(lists(off))) assert.ok(!after.includes('details'), 'and nothing starts after it');
});

await c.check('under the form it says what runs alongside what, and what then waits for both', () => {
  assert.equal(
    soonerWords(onboarding, 'hardware', 'request'),
    'It runs alongside Create account. Switch on access waits for both.',
  );
  assert.equal(
    soonerWords(clearance, 'open', 'request'),
    'It runs alongside Contractor security officer checks eligibility. Records checks, Referee 1 replies and Referee 2 replies wait for both. Only some cases get to Agency opens the case now. With this, every case that gets to Sponsor asks for clearance does it.',
  );
  assert.equal(
    soonerWords(onboarding, 'access', 'request'),
    'It runs alongside Create account. Switch on access no longer waits for the steps before it.',
    'nothing waits for a last step, and it gives up waiting itself',
  );
  assert.equal(
    soonerWords(expense, 'pay', 'submit'),
    'It runs alongside Manager approves. Only some cases get to Pay now. With this, every case that gets to Submit expense does it.',
    'a rejected expense would be paid too',
  );
  const moved = applyTries(onboarding, [{ kind: 'sooner', step: 'hardware', after: 'request' }]).flow;
  assert.equal(
    soonerWords(moved, 'list', 'request'),
    'It runs alongside Create account and Order hardware. Training on portal A waits for both.',
    'every case does the list, whatever runs beside the account',
  );
  assert.equal(soonerWords(onboarding, 'request', 'hardware'), '', 'a pair the engine refuses says nothing');
  assert.equal(soonerWords(line, 'b', 'a'), '', 'and so does one that changes nothing');
});

c.done();
console.log('FLOW SOONER OPTIONS OK');
