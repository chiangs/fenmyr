// Where a case's time goes, with no app: spansOf puts a run's steps on a timeline and marks the ones that ran only because the
// case was going round again, and holdups says what held a case up (a choice that sent it back, a step that could have
// started right after an earlier one, a step the case gave more hours than usual) by running the case again without it.
// On the client onboarding, clearance and expense flows, the first of which has the hours and the order of its hold-ups.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Case, Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { holdups, longest, type Span, spansOf } from '../src/kit/process/engine/time.ts';
import { applyTries, type Try } from '../src/kit/process/engine/tries.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';
import { first, move, step, tiny } from './support/tinyFlow.ts';

const load = (name: string) => read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
const onboarding = load('onboarding');
const clearance = load('clearance');
const expense = load('expense');

const caseOf = (flow: Flow, name: string): Case => {
  const k = flow.cases.find(x => x.name === name);
  if (!k) assert.fail(`no case ${name}`);
  return k;
};
const days = (hours: number) => Math.round((hours / 24) * 10) / 10;
const run = (flow: Flow, k: Case) => runCase(flow, k);
const spans = (flow: Flow, k: Case) => spansOf(flow, run(flow, k));
const names = (list: Span[]) => list.map(s => `${s.step}${s.visit}`);
const again = (flow: Flow, k: Case) => names(spans(flow, k).filter(s => s.again));
const where = (list: Span[]) => list.map(s => [s.step, s.visit, s.start, s.end]);

const documented = caseOf(onboarding, 'As documented');
const stale = caseOf(onboarding, 'With stale docs');
const sentBack = caseOf(clearance, 'Questionnaire sent back once');
// the onboarding flow with the order for the hardware started with the request: with it, the weekend no longer takes what
// the stale case's send-backs would save, so they are hold-ups too
const hardwareSooner = applyTries(onboarding, [{ kind: 'sooner', step: 'hardware', after: 'request' }]).flow;

const c = checks();

await c.check('a case takes 11.2 days as documented and 15.2 days with stale docs', () => {
  assert.equal(days(run(onboarding, documented).hours), 11.2);
  assert.equal(days(run(onboarding, stale).hours), 15.2);
});

await c.check('the spans of a case are its steps in the order they started, with the hours each ran', () => {
  assert.deepEqual(where(spans(onboarding, documented)), [
    ['request', 1, 0, 4],
    ['account', 1, 4, 28],
    // the list takes the host a working day, which they do in their hours: begun at 13:00, it ends the next day at 13:00
    ['list', 1, 28, 52],
    ['portal-a', 1, 52, 76],
    ['account-b', 1, 76, 100],
    // the training takes the client a working day too, begun on Friday afternoon and ended on the Monday, when the order starts
    ['portal-b', 1, 100, 172],
    ['hardware', 1, 172, 244],
    ['access', 1, 244, 268],
  ]);
  assert.deepEqual(where(spans(onboarding, stale)), [
    ['request', 1, 0, 4],
    ['account', 1, 4, 28],
    ['details', 1, 28, 52],
    ['account', 2, 52, 76],
    ['list', 1, 76, 100],
    ['portal-a', 1, 100, 172],
    ['link', 1, 172, 196],
    ['portal-a', 2, 196, 220],
    ['account-b', 1, 220, 244],
    ['portal-b', 1, 244, 268],
    ['hardware', 1, 268, 340],
    ['access', 1, 340, 364],
  ]);
});

await c.check('a step that is active twice at once is paired with its own finish, the earlier start first', () => {
  // X is reached by B at hour 2 and by C at hour 4, and takes 5 hours each time, which P does in their hours, so the second
  // go, begun with 4 of them left in the day, ends the next morning
  const flow = tiny({
    steps: [step('a', 1), step('b', 1), step('c', 3), step('x', 5)],
    moves: [move('a', ['b', 'c']), move('b', 'x'), move('c', 'x')],
  });
  assert.deepEqual(where(spans(flow, first(flow))), [
    ['a', 1, 0, 1],
    ['b', 1, 1, 2],
    ['c', 1, 1, 4],
    ['x', 1, 2, 7],
    ['x', 2, 4, 25],
  ]);
  assert.deepEqual(again(flow, first(flow)), [], 'two branches reaching a step is not going round');
});

await c.check('what ran because the case went round again is marked, and the check that sent it back is not', () => {
  assert.deepEqual(again(onboarding, documented), []);
  // the host's answer, the second go at the account, finding the link and the second go at portal A: not the account or
  // portal A the first time, which were going to happen anyway
  assert.deepEqual(again(onboarding, stale), ['details1', 'account2', 'link1', 'portal-a2']);
  assert.deepEqual(again(clearance, sentBack), ['questionnaire2', 'complete2']);
  assert.deepEqual(again(clearance, caseOf(clearance, 'Ravi, SC')), []);
});

await c.check('going round through a fork marks every branch the second time, whichever finished last', () => {
  // the adjudicator asks for more, so the questionnaire, the check, the agency's case and both referees and the records
  // check all run a second time, and the adjudicator again; the first adjudication sent it back and is not marked
  const more: Case = {
    ...caseOf(clearance, 'Ravi, SC'),
    choices: { ...caseOf(clearance, 'Ravi, SC').choices, adjudicate: ['Ask for more', 'Grant'] },
  };
  assert.deepEqual(again(clearance, more), [
    'questionnaire2',
    'complete2',
    'open2',
    'interim2',
    'records-check2',
    'reference-12',
    'reference-22',
    'adjudicate2',
  ]);
});

await c.check('a step reached on two branches with nothing to decide between them is not going round', () => {
  const flow = tiny({
    steps: [step('a', 1), step('b', 2), step('c', 2), step('d', 1)],
    moves: [move('a', ['b', 'c']), move('b', 'd'), move('c', 'd')],
  });
  assert.deepEqual(names(spans(flow, first(flow))), ['a1', 'b1', 'c1', 'd1', 'd2']);
  assert.deepEqual(again(flow, first(flow)), []);
});

await c.check(
  'a case stopped for going round too often ends its open spans where it stops, and has no hold-ups',
  () => {
    const flow = tiny({
      steps: [step('a', 1), step('b', 1000)],
      moves: [move('a', ['a', 'b'])],
    });
    const o = run(flow, first(flow));
    assert.equal(o.loop, 'a');
    const open = spansOf(flow, o).filter(s => s.step === 'b');
    assert.ok(open.length > 0);
    assert.ok(open.every(s => s.end === o.hours));
    assert.deepEqual(holdups(flow, first(flow)), []);
  },
);

await c.check(
  'a case with stale docs is held up most by the hardware, then once that starts sooner, by Details missing and the stale link',
  () => {
    // the order started with the request saves a day, and each send-back, and each step that could start with the request,
    // 20 hours: the steps of people with no limit are done in their hours, and stand still outside them. The account for
    // portal B saves the very same 20 hours as the list does (the third row), so it says so
    assert.deepEqual(holdups(onboarding, stale), [
      { kind: 'sooner', step: 'hardware', after: 'request', saves: 24 },
      { kind: 'back', move: 'account-details', saves: 20 },
      { kind: 'sooner', step: 'list', after: 'request', saves: 20 },
      { kind: 'back', move: 'portal-a-link', saves: 20 },
      { kind: 'sooner', step: 'account-b', after: 'request', saves: 20, shares: 2 },
      { kind: 'sooner', step: 'portal-b', after: 'request', saves: 20 },
    ]);
    assert.equal(days(24), 1.0);
    const found = holdups(hardwareSooner, stale);
    assert.deepEqual(found.slice(0, 2), [
      { kind: 'back', move: 'account-details', saves: 96 },
      { kind: 'back', move: 'portal-a-link', saves: 96 },
    ]);
    assert.deepEqual(
      found.slice(0, 2).map(h => days(h.saves)),
      [4.0, 4.0],
    );
    assert.ok(found.slice(2).every(h => h.kind === 'sooner'));
    assert.deepEqual(
      found.map(h => h.saves),
      found.map(h => h.saves).toSorted((x, y) => y - x),
      'most saved first',
    );
    const sooner = found.flatMap(h => (h.kind === 'sooner' ? [h.step] : []));
    assert.ok(!sooner.includes('access'), 'a step that waits for the others could not start sooner');
    assert.ok(!sooner.includes('account') && !sooner.includes('portal-a'), 'nor one that goes round');
  },
);

await c.check(
  'the case as documented is held up only by steps that could start with the request, which save a weekend',
  () => {
    assert.deepEqual(
      holdups(onboarding, documented).map(h => [h.kind, h.kind === 'sooner' ? h.step : '', h.saves]),
      [
        ['sooner', 'list', 72],
        ['sooner', 'account-b', 72],
        ['sooner', 'portal-b', 72],
        ['sooner', 'hardware', 72],
      ],
      'the training on portal B begins on a Friday afternoon and ends on the Monday after, which each of them saves',
    );
    assert.equal(days(72), 3.0);
  },
);

await c.check('the hold-ups are the hours of the case run again without them', () => {
  const sooner: Try = { kind: 'sooner', step: 'hardware', after: 'request' };
  const missing: Try = { kind: 'off', move: 'account-details' };
  const hours = (...tries: Try[]) => {
    const { flow, ignored } = applyTries(onboarding, tries);
    assert.deepEqual(ignored, []);
    return days(run(flow, caseOf(flow, 'With stale docs')).hours);
  };
  assert.equal(hours(sooner), 14.2);
  assert.equal(hours(missing), 14.3, 'Details missing saves 20 hours, and 4 days once the order goes sooner');
  assert.equal(hours(sooner, missing), 10.2);
});

await c.check('a step is started sooner after the earliest step that saves the most', () => {
  // with nothing between, starting after the account saves the same as after the request, so the earlier one is offered
  const found = holdups(onboarding, stale).filter(h => h.kind === 'sooner' && h.step === 'hardware');
  assert.deepEqual(found, [{ kind: 'sooner', step: 'hardware', after: 'request', saves: 24 }]);
  // a step between that sets what the hardware needs would be skipped over, so it starts after that step instead
  const needs: Flow = {
    ...onboarding,
    steps: onboarding.steps.map(s =>
      s.id === 'account' ? { ...s, sets: { sponsor: 'Dana' } } : s.id === 'hardware' ? { ...s, uses: ['sponsor'] } : s,
    ),
  };
  assert.deepEqual(
    holdups(needs, stale).filter(h => h.kind === 'sooner' && h.step === 'hardware'),
    [{ kind: 'sooner', step: 'hardware', after: 'account', saves: 24 }],
  );
});

await c.check('a step that is not certain once the earlier one is done is not offered sooner', () => {
  // Pay is not reached by every case that has been submitted, so paying right after submitting is not offered
  for (const k of expense.cases) {
    const found = holdups(expense, k);
    assert.ok(
      found.every(h => h.kind === 'slow'),
      `${k.name}: ${JSON.stringify(found)}`,
    );
  }
});

await c.check('a step every case does is still offered sooner when another runs beside the steps before it', () => {
  // the hardware runs on its own branch to the last step, which doesn't make the steps on the other branch any less certain
  const { flow } = applyTries(onboarding, [{ kind: 'sooner', step: 'hardware', after: 'request' }]);
  const found = holdups(flow, caseOf(flow, 'With stale docs'));
  const sooner = found.flatMap(h => (h.kind === 'sooner' ? [h] : []));
  assert.ok(
    sooner.some(h => h.step === 'portal-b' || h.step === 'account-b'),
    JSON.stringify(found),
  );
  assert.ok(
    sooner.some(h => h.after === 'request'),
    `one of them right after the request: ${JSON.stringify(sooner)}`,
  );
});

await c.check('a case the adjudicator sent back once is held up by the questionnaire going back, and only that', () => {
  assert.deepEqual(holdups(clearance, sentBack), [{ kind: 'back', move: 'w-send-back', saves: 168 }]);
  assert.equal(days(168), 7.0);
  for (const name of ['Ravi, SC', 'Refused', 'Not eligible'])
    assert.deepEqual(holdups(clearance, caseOf(clearance, name)), []);
});

await c.check('a step the case gave more hours than usual is a hold-up when its usual hours would save some', () => {
  // with the usual 24 hours, Pay begins on the Tuesday and ends in 48, where after 96 it begins on the Friday and its day of
  // work, done in Jo's hours, ends on the Monday, 72 hours on: the 72 hours of approve and the 24 of the weekend
  assert.deepEqual(holdups(expense, caseOf(expense, 'Hotel, Priya away')), [
    { kind: 'slow', step: 'approve', usual: 24, took: 96, saves: 96 },
  ]);
  // a referee who takes longer is not what holds the case up when the records checks take longer still
  assert.deepEqual(holdups(clearance, caseOf(clearance, 'Ravi, SC, one referee slow')), []);
  assert.deepEqual(holdups(expense, caseOf(expense, 'Train to York')), []);
  // a step the case gives fewer hours than usual does not hold it up
  const quick: Case = { ...caseOf(expense, 'Train to York'), takes: { approve: 1 } };
  assert.deepEqual(holdups(expense, quick), []);
});

await c.check('a hold-up is left out when the case reaches another end without it', () => {
  // Retry sends the case back, and B sets the amount that makes the second pass fail: without the retry it passes
  const flow = tiny({
    steps: [step('a', 24), step('b', 24, { sets: { amount: 500 } })],
    ends: [
      { id: 'ok', name: 'Ok' },
      { id: 'failed', name: 'Failed' },
    ],
    moves: [
      move('a', 'b', { choice: 'Retry' }),
      move('b', 'a'),
      move('a', 'failed', { choice: 'Pass', if: { field: 'amount', op: '>', value: 100 } }),
      move('a', 'ok', { choice: 'Pass' }),
    ],
    cases: [{ id: 'k', name: 'K', values: { amount: 50 }, choices: { a: ['Retry', 'Pass'] } }],
  });
  assert.equal(run(flow, first(flow)).end, 'failed');
  const without = applyTries(flow, [{ kind: 'off', move: 'a-bRetry' }]);
  assert.deepEqual(without.ignored, []);
  assert.equal(run(without.flow, first(without.flow)).end, 'ok', 'it saves a day, but at another end');
  assert.deepEqual(holdups(flow, first(flow)), []);
});

await c.check('a hold-up is left out when the case breaks a rule without it that it did not break before', () => {
  const flow: Flow = {
    ...onboarding,
    rules: [
      {
        id: 'training-first',
        text: 'Hardware is ordered only after the training on portal B.',
        when: 'always',
        if: { kind: 'visited', step: 'hardware' },
        must: { kind: 'visited', step: 'portal-b' },
        cards: [],
      },
    ],
  };
  assert.deepEqual(run(flow, documented).broken, []);
  const found = holdups(flow, documented);
  // only starting the order once the account for portal B is done, which is as the training on portal B is reached, keeps it,
  // and those days are the very ones that starting the training with the request saves, the third row
  assert.deepEqual(
    found.filter(h => h.kind === 'sooner' && h.step === 'hardware'),
    [{ kind: 'sooner', step: 'hardware', after: 'account-b', saves: 72, shares: 2 }],
  );
  assert.deepEqual(
    found.flatMap(h => (h.kind === 'sooner' && h.step !== 'hardware' ? [h.step] : [])),
    ['list', 'account-b', 'portal-b'],
    'the others that could start with the request are not touched by the rule',
  );
});

await c.check('a case that reaches no end has no hold-ups', () => {
  const { flow } = applyTries(expense, [{ kind: 'off', move: 'w-under' }]);
  const lunch = caseOf(flow, 'Team lunch');
  assert.equal(run(flow, lunch).end, undefined);
  assert.deepEqual(holdups(flow, lunch), []);
});

await c.check(
  'the longest span is the longest a step ran, the earliest on a tie, and none when there are no spans',
  () => {
    // the training on portal B, over a weekend, ran 72 hours as the order did, and the earlier of the two is the longest
    const training = longest(spans(onboarding, documented));
    assert.deepEqual([training?.step, training?.end], ['portal-b', 172]);
    const tied: Span[] = [
      { step: 'a', visit: 1, start: 0, end: 5, again: false },
      { step: 'b', visit: 1, start: 5, end: 10, again: false },
      { step: 'c', visit: 1, start: 10, end: 12, again: false },
    ];
    assert.equal(longest(tied)?.step, 'a');
    assert.equal(longest([]), undefined);
  },
);

await c.check('the flows it is given are as they were', () => {
  const [flow, k] = [structuredClone(onboarding), structuredClone(stale)];
  holdups(flow, k);
  spansOf(flow, run(flow, k));
  assert.deepEqual(flow, onboarding);
  assert.deepEqual(k, stale);
});

c.done();
console.log('FLOW TIME OK');
