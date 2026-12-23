// Hold-ups that save the same days, with no app. Time's table prices each row by running the case again without it, so two
// rows can share a saving: doing both saves no more than the larger one alone, and an hour more. A row among the first five
// that shares with an earlier row says so in its "What happened", naming the earlier row. When the two save the same days,
// within an hour of each other, it says the days are the same and how many. When it saves more than an hour less, its days lie
// inside the earlier row's, so it says that together they save no more than that one does alone. On the client onboarding flow,
// whose stale case's account for portal B waits for the same Monday as the list does, on the repairs flow, whose sign-off
// could start sooner but is inside the days the part's visit costs, and on small flows for a send-back and a slow step. Two
// send-backs to the same step, as the clearance flow's two checks send a questionnaire back to its candidate, are called by the
// step that sent the case back too, in their rows, in the headline and in the sentence of the row that shares with the other,
// and a send-back alone is called as it always was.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Case, Flow } from '../src/kit/process/engine/flow.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { holdups, MOST } from '../src/kit/process/engine/time.ts';
import { applyTries, type Try } from '../src/kit/process/engine/tries.ts';
import { caseTime } from '../src/kit/process/views/timeWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { first, move, step, tiny } from './support/tinyFlow.ts';

const onboarding = readFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/onboarding.flow.json', 'utf8')));
const repairs = readFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/repairs.flow.json', 'utf8')));
const clearanceRaw = JSON.parse(fs.readFileSync('tests/fixtures/flow/clearance.flow.json', 'utf8'));
const clearance = readFlow(clearanceRaw);
const caseOf = (flow: Flow, name: string): Case =>
  flow.cases.find(k => k.name === name) ?? assert.fail(`no case ${name}`);
const stale = caseOf(onboarding, 'With stale docs');
const documented = caseOf(onboarding, 'As documented');
const rowsOf = (flow: Flow, k: Case) => caseTime(flow, k, runCase(flow, k)).savings;
// the hours a case saves with the changes made together
const savedWith = (flow: Flow, k: Case, ...tries: Try[]): number => {
  const own = { ...flow, cases: [k] };
  const made = applyTries(own, tries);
  assert.deepEqual(made.ignored, [], 'every change can be made');
  const [kept] = made.flow.cases;
  return runCase(own, k).hours - runCase(made.flow, kept ?? assert.fail('no case')).hours;
};
const soonerTry = (step: string): Try => ({ kind: 'sooner', step, after: 'request' });

// a person who works every hour checks a claim, which misses its receipt once, so the check sends the case to find the receipt
// and takes it again. No step takes time as usual, and the case's receipt takes 9 hours
const claim = tiny({
  people: [{ id: 'p', name: 'P', system: true }],
  steps: [step('check', 0, { name: 'Check the claim' }), step('receipt', 0, { name: 'Find the receipt' })],
  moves: [
    move('check', 'receipt', { id: 'missing', choice: 'Missing receipt' }),
    move('receipt', 'check'),
    move('check', 'done', { id: 'fine', choice: 'Fine' }),
  ],
  ends: [{ id: 'done', name: 'Done' }],
  cases: [{ id: 'k', name: 'K', choices: { check: ['Missing receipt', 'Fine'] }, takes: { receipt: 9 } }],
});

const c = checks();

await c.check(
  'with stale docs the account for portal B says it saves the same days as the list, and no other row does',
  () => {
    const rows = rowsOf(onboarding, stale);
    assert.deepEqual(
      rows.map(r => r.what),
      [
        'Order hardware waits for steps it may not need',
        'Being sent back to Create account',
        'Send training list waits for steps it may not need',
        'Being sent back to Training on portal A',
        'Create account for portal B waits for steps it may not need',
      ],
    );
    const says = rows.filter(r => r.happened.includes('These are the same'));
    assert.deepEqual(
      says.map(r => [r.what, r.saves]),
      [['Create account for portal B waits for steps it may not need', '−0.8 days']],
    );
    assert.ok(
      says[0]?.happened.endsWith(
        'it could start right after Request onboarding. These are the same 0.8 days that starting Send training list sooner saves.',
      ),
      says[0]?.happened,
    );
    assert.deepEqual(
      holdups(onboarding, stale).map(h => h.shares),
      [undefined, undefined, undefined, undefined, 2, undefined],
      'the list is the third row, and it is the first the account shares its saving with',
    );
  },
);

await c.check('as documented no row says it, since two rows save 3.8 days together and 3 days each', () => {
  const rows = holdups(onboarding, documented);
  assert.deepEqual(
    rows.map(h => h.saves / 24),
    [3, 3, 3, 3],
  );
  assert.ok(rows.every(h => h.shares === undefined));
  assert.ok(rowsOf(onboarding, documented).every(r => !r.happened.includes('These are the same')));
  // 92 hours is 3.8 days, more than the 72 and an hour that sharing allows
  assert.equal(savedWith(onboarding, documented, soonerTry('list'), soonerTry('account-b')), 92);
});

await c.check('only the first five rows are looked at, so the sixth says nothing though it would share', () => {
  const rows = holdups(onboarding, stale);
  assert.equal(rows.length, MOST + 1);
  assert.deepEqual(
    rows.map(h => (h.kind === 'sooner' ? h.step : h.kind)),
    ['hardware', 'back', 'list', 'back', 'account-b', 'portal-b'],
  );
  assert.equal(rows[MOST]?.shares, undefined);
  // the training on portal B waits for the same Monday as the list, so with both it saves what the list does alone
  assert.equal(
    savedWith(onboarding, stale, soonerTry('list'), soonerTry('portal-b')),
    rows[2]?.saves,
    'the sixth row would share its saving with the list',
  );
  assert.equal(rowsOf(onboarding, stale).length, MOST, 'and the table shows five');
});

await c.check('a send-back is called by not being sent back, and the row that shares its saving says so', () => {
  // without being sent back the case saves the 9 hours of finding the receipt, and a receipt that takes 9 hours rather than
  // none saves the same 9
  const k = first(claim);
  assert.deepEqual(
    holdups(claim, k).map(h => [h.kind, h.saves, h.shares]),
    [
      ['back', 9, undefined],
      ['slow', 9, 0],
    ],
  );
  const [back, slow] = rowsOf(claim, k);
  assert.equal(back?.happened, 'At Check the claim, “Missing receipt” sent the case to Find the receipt.');
  assert.equal(
    slow?.happened,
    'P took 9 h, not the usual 0 h. These are the same 9 hours that not being sent back to Check the claim saves.',
  );
});

await c.check('a slow step is called by taking its usual time, and the row that shares its saving says so', () => {
  // the check sends the case to the preparation, which only that round does, and which takes 9 hours here and none as usual.
  // Being sent back saves those 9, the very ones the slow step saves, and the slow step comes first in the flow
  const flow = tiny({
    people: [{ id: 'p', name: 'P', system: true }],
    steps: [
      step('intake', 0, { name: 'Take it in' }),
      step('work', 0, { name: 'Prepare' }),
      step('check', 0, { name: 'Check' }),
    ],
    moves: [
      move('intake', 'check'),
      move('check', 'work', { id: 'again', choice: 'Again' }),
      move('work', 'check'),
      move('check', 'done', { id: 'fine', choice: 'Fine' }),
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K', choices: { check: ['Again', 'Fine'] }, takes: { work: 9 } }],
  });
  const k = first(flow);
  assert.deepEqual(
    holdups(flow, k).map(h => [h.kind, h.saves, h.shares]),
    [
      ['slow', 9, undefined],
      ['back', 9, 0],
    ],
  );
  const [slow, back] = rowsOf(flow, k);
  assert.equal(slow?.happened, 'P took 9 h, not the usual 0 h.');
  assert.equal(
    back?.happened,
    'At Check, “Again” sent the case to Prepare. These are the same 9 hours that Prepare taking its usual time saves.',
  );
});

await c.check('a row that saves more than an hour less than the row it shares with says it is inside it', () => {
  // being sent back for a part saves 70 hours, and signing the repair off as soon as it is reported saves 17 of them: with
  // both the case saves the 70 and no more, so the sign-off's days are not the same days but are among them
  const boiler = caseOf(repairs, 'A boiler that needs a part');
  const found = holdups(repairs, boiler);
  assert.deepEqual(
    found.map(h => [h.kind, h.saves, h.shares]),
    [
      ['back', 70, undefined],
      ['sooner', 17, 0],
    ],
  );
  const [back, sign] = rowsOf(repairs, boiler);
  assert.equal(back?.what, 'Being sent back to Visit and fix');
  assert.equal(sign?.saves, '−0.7 days');
  assert.ok(
    sign?.happened.endsWith(
      'it could start right after Report the repair. Together with not being sent back to Visit and fix, it saves no more than that does alone.',
    ),
    sign?.happened,
  );
  assert.ok(!sign?.happened.includes('These are the same'), 'it does not say the days are the same');
  assert.ok(!back?.happened.includes('Together with'), 'and the row it shares with says nothing');
});

const TO = 'Candidate fills in the questionnaire';
const BY_ADJUDICATOR = `${TO} from Adjudicator decides`;
const BY_SECURITY = `${TO} from Security officer checks it is complete`;

await c.check('a send-back alone to a step is called by that step, as it always was', () => {
  const once = caseOf(clearance, 'Questionnaire sent back once');
  const own = { ...clearance, cases: [once] };
  const time = caseTime(own, once, runCase(own, once));
  assert.deepEqual(
    time.savings.map(r => r.what),
    [`Being sent back to ${TO}`],
  );
  assert.equal(time.headline, `Being sent back to ${TO} cost 7 of the 50 days`);
});

await c.check('two send-backs to the same step are told apart by the step that sent the case back', () => {
  // the security check sends the questionnaire back, and so does the adjudicator after it
  const once = caseOf(clearance, 'Questionnaire sent back once');
  const twice = {
    ...once,
    choices: {
      ...once.choices,
      adjudicate: ['Ask for more', 'Grant'],
      complete: ['Send back', 'Complete', 'Complete'],
    },
  };
  const own = { ...clearance, cases: [twice] };
  const time = caseTime(own, twice, runCase(own, twice));
  assert.deepEqual(
    time.savings.map(r => r.what),
    [`Being sent back to ${BY_ADJUDICATOR}`, `Being sent back to ${BY_SECURITY}`],
  );
  assert.equal(time.headline, `Being sent back to ${BY_ADJUDICATOR} cost 42 of the 92 days`);
});

await c.check('the row that shares its saving with another send-back to the step names that one by its sender', () => {
  const volume = { perWeek: 5, weeks: 26, one: 'case', many: 'cases', cards: ['v'] };
  const flow = readFlow({ ...clearanceRaw, volume });
  const made = madeCases(flow, 0).find(m => m.kase.id === 'made-4') ?? assert.fail('no made-4');
  const own = { ...flow, cases: [made.kase] };
  const [adjudicator, security] = caseTime(own, made.kase, runCase(own, made.kase)).savings;
  assert.equal(adjudicator?.what, `Being sent back to ${BY_ADJUDICATOR}`);
  assert.equal(security?.what, `Being sent back to ${BY_SECURITY}`);
  assert.ok(
    security?.happened.endsWith(
      `Together with not being sent back to ${BY_ADJUDICATOR}, it saves no more than that does alone.`,
    ),
    security?.happened,
  );
});

c.done();
console.log('TIME SHARED OK');
