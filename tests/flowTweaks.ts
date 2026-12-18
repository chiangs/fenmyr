// A process prototype's controls set the numbers of its flow without a build: withTweaks reads the controls named
// flow.<part>.<id>.<field> and the person's `cases`, and gives the flow they describe. Run on the expense flow, where
// lowering the move that pays a manager's approval from £1,001 to £1,000 sends Taxi and hotel through Finance checks.
// A control that names nothing or doesn't fit is ignored and said so, other controls are left alone, and the flow it was
// given is never changed. The edits the Cases view makes to a case read the same way. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Case, Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { newCase, offered, withChoice, withValue } from '../src/kit/process/views/caseEdits.ts';
import { caseRows } from '../src/kit/process/views/caseWords.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';

const expense = read(JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8')));
const part = <T extends { id: string }>(list: T[], id: string): T => {
  const x = list.find(y => y.id === id);
  if (!x) assert.fail(`no ${id}`);
  return x;
};
const broke = (flow: Flow) =>
  caseRows(
    flow,
    flow.cases.map(k => runCase(flow, k)),
  )
    .filter(r => r.broke.length > 0)
    .map(r => r.name);
const pathOf = (flow: Flow, id: string) =>
  caseRows(
    flow,
    flow.cases.map(k => runCase(flow, k)),
  ).find(r => r.id === id)?.path;
const taxi = part(expense.cases, 'taxi');

const c = checks();

await c.check('a reminder is sent after the hours a control gives, and every so often after', () => {
  const { flow, ignored } = withTweaks(expense, { 'flow.reminders.chase.after': 48, 'flow.reminders.chase.every': 12 });
  assert.deepEqual(ignored, []);
  assert.equal(part(flow.reminders, 'chase').after, 48);
  assert.equal(part(flow.reminders, 'chase').every, 12);
  assert.equal(part(expense.reminders, 'chase').after, 72, 'the flow it was given is as it was');
  const away = caseRows(
    flow,
    flow.cases.map(k => runCase(flow, k)),
  ).find(r => r.id === 'away');
  assert.match(away?.waited ?? '', /^Waited 2 days with Priya$/, 'the case that waits is reminded sooner');
});

await c.check('a move compares with the value a control gives, so a case goes another way', () => {
  assert.deepEqual(broke(expense), ['Taxi and hotel'], 'as flow.json has it, £1,001 skips Finance');
  const { flow, ignored } = withTweaks(expense, { 'flow.moves.w-small.value': 1000 });
  assert.deepEqual(ignored, []);
  assert.deepEqual(broke(flow), [], 'at £1,000 nothing breaks a rule');
  assert.equal(
    pathOf(flow, 'taxi'),
    'Submit expense → Manager approves → Finance checks',
    'Taxi and hotel goes to Finance checks, where nobody has chosen yet',
  );
  assert.equal(pathOf(flow, 'laptop'), 'Submit expense → Manager approves → Pay', 'and £1,000 still does not');
  const move = part(flow.moves, 'w-small');
  assert.deepEqual(move.if, { kind: 'field', field: 'amount', op: '<=', value: 1000 }, 'only the value changed');
  assert.deepEqual(
    part(expense.moves, 'w-small').if,
    { kind: 'field', field: 'amount', op: '<=', value: 1001 },
    'and the flow it was given still says £1,001',
  );
});

await c.check('a step takes the hours a control gives, and is done by the person it names', () => {
  const { flow, ignored } = withTweaks(expense, { 'flow.steps.pay.takes': 4, 'flow.steps.pay.by': 'sam' });
  assert.deepEqual(ignored, []);
  assert.equal(part(flow.steps, 'pay').takes, 4);
  assert.equal(part(flow.steps, 'pay').by, 'sam');
  assert.equal(part(flow.steps, 'approve').by, 'priya', 'the others are as they were');
  assert.ok(runCase(flow, taxi).hours < runCase(expense, taxi).hours, 'a quicker payment is a shorter case');
  assert.deepEqual(part(flow.steps, 'pay').takesSaid, { cards: [], source: 'control' }, 'and the person set that time');
  const still = withTweaks(expense, { 'flow.steps.pay.takes': 48 }).flow;
  assert.deepEqual(still, expense, 'a control at the time the flow has sets nothing, so a guess stays one');
});

await c.check('what a person may do is a list, or text split at commas', () => {
  const list = withTweaks(expense, { 'flow.people.sam.authority': ['Release payments', ' Approve expenses '] });
  assert.deepEqual(part(list.flow.people, 'sam').authority, ['Release payments', 'Approve expenses']);
  const text = withTweaks(expense, { 'flow.people.sam.authority': 'Release payments, Approve expenses,' });
  assert.deepEqual(part(text.flow.people, 'sam').authority, ['Release payments', 'Approve expenses']);
  const none = withTweaks(expense, { 'flow.people.jo.authority': '' });
  assert.deepEqual(part(none.flow.people, 'jo').authority, [], 'no text is no authority');
  assert.deepEqual(
    [list, text, none].flatMap(r => r.ignored),
    [],
  );
});

await c.check('a control that names nothing or does not fit changes nothing and is listed with why', () => {
  const tweaks = {
    'flow.steps.nowhere.takes': 3,
    'flow.steps.pay.colour': 'red',
    'flow.stars.pay.takes': 3,
    'flow.steps.pay': 3,
    'flow.steps.pay.takes.more': 3,
    'flow.steps.pay.takes': 'soon',
    'flow.steps.pay.by': 'nobody',
    'flow.reminders.chase.after': 0,
    'flow.moves.w-small.value': 'lots',
    'flow.moves.w-paid.value': 5,
    'flow.people.sam.authority': 5,
  };
  const { flow, ignored } = withTweaks(expense, tweaks);
  assert.deepEqual(flow, expense, 'the flow is as it was');
  assert.deepEqual(
    ignored.map(i => i.split(':')[0]),
    Object.keys(tweaks),
    'each is listed, in the order it came',
  );
  assert.equal(ignored[0], 'flow.steps.nowhere.takes: names no step nowhere');
  assert.equal(ignored[5], 'flow.steps.pay.takes: needs a number of hours');
  assert.equal(ignored[8], 'flow.moves.w-small.value: needs a value amount can be');
  assert.equal(ignored[9], 'flow.moves.w-paid.value: has no condition on one field to give a value to');
});

await c.check('a control that is not about the flow is left alone, and says nothing', () => {
  const { flow, ignored } = withTweaks(expense, { accent: '#fff', 'flowers.count': 3, flow: 1, 'cases.x': 1 });
  assert.deepEqual(flow, expense);
  assert.deepEqual(ignored, []);
});

await c.check('the person’s cases take the place of the flow’s, whatever they are', () => {
  const mine = [
    { id: 'big', name: 'Big purchase', values: { amount: 5000, receipt: true }, choices: { approve: ['Approve'] } },
    { id: 'tiny', name: 'Tiny', values: { amount: 5 }, cards: ['c1'] },
  ];
  const { flow, ignored } = withTweaks(expense, { cases: mine });
  assert.deepEqual(ignored, []);
  assert.deepEqual(
    flow.cases.map(k => k.id),
    ['big', 'tiny'],
  );
  assert.deepEqual(part(flow.cases, 'big').choices, { approve: ['Approve'] });
  assert.deepEqual(part(flow.cases, 'big').takes, {}, 'what a case leaves out is as parseFlow reads it');
  assert.deepEqual(part(flow.cases, 'tiny').cards, ['c1']);
  assert.equal(expense.cases.length, 6, 'the flow it was given keeps its own');
  assert.deepEqual(withTweaks(expense, { cases: [] }).flow.cases, [], 'none at all is none');
  for (const nothing of [null, undefined])
    assert.deepEqual(
      withTweaks(expense, { cases: nothing }).flow.cases,
      expense.cases,
      'null is no cases of their own',
    );
});

await c.check('a case the flow cannot run is dropped, and listed with where it is wrong', () => {
  const { flow, ignored } = withTweaks(expense, {
    cases: [
      { id: 'fine', name: 'Fine', values: { amount: 10 } },
      { id: 'nowhere', name: 'Nowhere', choices: { nowhere: ['Approve'] } },
      { id: 'maybe', name: 'Maybe', choices: { approve: ['Maybe'] } },
      { id: 'words', name: 'Words', values: { amount: 'lots' } },
      { id: 'fine', name: 'Again' },
      { id: 'blank', name: ' ' },
      { name: 'No id' },
      'not a case',
    ],
  });
  assert.deepEqual(
    flow.cases.map(k => k.id),
    ['fine'],
    'only the first case that reads is kept',
  );
  assert.deepEqual(ignored, [
    "cases.nowhere: choices names a step that doesn't exist (nowhere)",
    'cases.maybe.choices.approve: no move from approve is chosen by "Maybe"',
    'cases.words.values: amount can\'t be "lots"',
    'cases.fine: has the same id as another',
    'cases.blank: name must be text',
    'cases[6]: needs an id of letters, digits, - or _',
    'cases[7]: must be an object',
  ]);
  assert.deepEqual(withTweaks(expense, { cases: 'all of them' }).ignored, ['cases: must be a list of cases']);
});

await c.check('the flow’s own controls are read before its cases, so each reads the flow as set', () => {
  const { flow } = withTweaks(expense, {
    'flow.moves.w-small.value': 1000,
    cases: [{ id: 'x', name: 'X', values: { amount: 1001, receipt: true }, choices: { approve: ['Approve'] } }],
  });
  assert.equal(pathOf(flow, 'x'), 'Submit expense → Manager approves → Finance checks');
});

await c.check('a case added in the Cases view reads, and runs', () => {
  const added: Case = newCase(expense);
  assert.equal(added.name, 'New case');
  assert.ok(!expense.cases.some(k => k.id === added.id), 'with an id no other case has');
  const named = newCase({ ...expense, cases: [...expense.cases, added] });
  assert.notEqual(named.id, added.id, 'the next has another');
  assert.equal(named.name, 'New case 2', 'and another name');
  const amount = part(expense.fields, 'amount');
  let k = withValue(added, amount, '5000');
  k = withChoice(k, 'approve', 0, 'Approve');
  assert.deepEqual(k.values, { amount: 5000 });
  assert.deepEqual(k.choices, { approve: ['Approve'] });
  const { flow, ignored } = withTweaks(expense, { cases: [...expense.cases, k] });
  assert.deepEqual(ignored, [], 'it is a case the flow can run');
  assert.equal(flow.cases.length, 7);
  assert.equal(
    pathOf(flow, k.id),
    'Submit expense → Manager approves → Finance checks',
    'at £5,000 it goes to Finance',
  );
});

await c.check('a value or a choice is typed into a case, and taken out again by leaving it empty', () => {
  const field = (id: string) => part(expense.fields, id);
  let k = newCase(expense);
  k = withValue(k, field('amount'), '12.5');
  k = withValue(k, field('purpose'), 'Stamps');
  k = withValue(k, field('receipt'), 'yes');
  assert.deepEqual(k.values, { amount: 12.5, purpose: 'Stamps', receipt: true });
  k = withValue(k, field('receipt'), 'no');
  assert.equal(k.values.receipt, false, 'no is a value too');
  k = withValue(k, field('amount'), 'lots');
  assert.equal(k.values.amount, 12.5, 'what is not a number leaves the amount as it was');
  for (const id of ['amount', 'purpose', 'receipt']) k = withValue(k, field(id), '');
  assert.deepEqual(k.values, {}, 'empty takes each out');
  const before = k;
  withValue(k, field('amount'), '3');
  assert.deepEqual(before.values, {}, 'and the case it was given is as it was');

  k = withChoice(k, 'approve', 0, 'Approve');
  k = withChoice(k, 'approve', 1, 'Reject');
  assert.deepEqual(k.choices, { approve: ['Approve', 'Reject'] }, 'one for each visit');
  k = withChoice(k, 'approve', 0, 'Reject');
  assert.deepEqual(k.choices, { approve: ['Reject', 'Reject'] });
  k = withChoice(k, 'approve', 0, '');
  assert.deepEqual(k.choices, { approve: ['Reject'] }, 'empty takes that visit out');
  k = withChoice(k, 'approve', 0, '');
  assert.deepEqual(k.choices, {}, 'and the step with it, once it has none');
});

await c.check('a step offers the choices its moves offer, once each', () => {
  assert.deepEqual(offered(expense, 'approve'), ['Reject', 'Approve']);
  assert.deepEqual(offered(expense, 'finance'), ['Approve', 'Reject']);
  assert.deepEqual(offered(expense, 'pay'), [], 'a step with no choice to make offers none');
});

c.done();
