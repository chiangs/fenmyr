// Changes the person tries on a process, with no app: applyTries gives the flow each makes on the expense approval flow
// (a number, skipping a step, giving a step to someone else, turning a path off, telling someone else, granting an
// authority), in order and each on what the ones before made, never changes the flow it is given, and lists a try that
// names nothing or changes nothing with why. tryText says each in words. How the tries compare on the cases is in
// flowScore.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import { findings } from '../src/kit/process/engine/checks.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { compareRuns, newBreaks } from '../src/kit/process/engine/score.ts';
import { applyTries, type Try, tryText } from '../src/kit/process/engine/tries.ts';
import { checks } from './support/checks.ts';

const read = (raw: unknown): Flow => {
  const p = parseFlow(raw);
  if (p.kind === 'bad') assert.fail(`the flow doesn't read:\n  ${p.errors.join('\n  ')}`);
  return p.flow;
};
const expense = read(JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8')));
const asGiven = structuredClone(expense);

const runs = (flow: Flow) => flow.cases.map(k => runCase(flow, k));
const part = <T extends { id: string }>(list: T[], id: string): T => {
  const x = list.find(y => y.id === id);
  if (!x) assert.fail(`no ${id}`);
  return x;
};
const run = (flow: Flow, id: string) => runCase(flow, part(flow.cases, id));
const pathOf = (flow: Flow, id: string) => run(flow, id).path.join(' > ');
const number = (
  part: 'moves' | 'reminders' | 'steps',
  id: string,
  field: 'value' | 'after' | 'every' | 'takes',
  value: number,
) => ({ kind: 'number', part, id, field, value }) satisfies Try;
const bigger = [number('moves', 'w-small', 'value', 5000), number('moves', 'w-big', 'value', 5000)];

const c = checks();

await c.check('a number on a move is what its condition compares with, and Conference goes to Pay', () => {
  const { flow, ignored } = applyTries(expense, bigger);
  assert.deepEqual(ignored, []);
  assert.deepEqual(part(flow.moves, 'w-big').if, { kind: 'field', field: 'amount', op: '>', value: 5000 });
  assert.deepEqual(part(flow.moves, 'w-small').if, { kind: 'field', field: 'amount', op: '<=', value: 5000 });
  assert.equal(pathOf(expense, 'conference'), 'submit > approve > finance', 'as it was, via Finance');
  assert.equal(pathOf(flow, 'conference'), 'submit > approve > pay', 'at £1,250 it no longer needs Finance');
  assert.equal(run(flow, 'conference').end, 'paid');
  const changes = compareRuns({ flow: expense, runs: runs(expense) }, { flow, runs: runs(flow) });
  assert.deepEqual(newBreaks(changes), ['finance-first'], 'and paid over £1,000 with no Finance is against the rule');
  assert.deepEqual(expense, asGiven, 'the flow it was given is as it was');
});

await c.check(
  'a number follows the rules of the controls: a step’s hours, a reminder’s repeats, what each needs',
  () => {
    const tries = [number('steps', 'pay', 'takes', 4), number('reminders', 'chase', 'every', 12)];
    const { flow, ignored } = applyTries(expense, tries);
    assert.deepEqual(ignored, []);
    assert.equal(part(flow.steps, 'pay').takes, 4);
    assert.equal(part(flow.reminders, 'chase').every, 12);
    const bad = [
      number('steps', 'pay', 'takes', -1),
      number('reminders', 'chase', 'after', 0),
      number('moves', 'w-paid', 'value', 5),
      number('moves', 'w-small', 'after', 5),
      number('steps', 'pay', 'takes', Number.NaN),
    ];
    const got = applyTries(expense, bad);
    assert.deepEqual(got.flow, expense);
    assert.deepEqual(
      got.ignored.map(i => i.why),
      [
        'needs a number of hours',
        'needs a number of hours above 0',
        'has no condition on one field to give a value to',
        'names nothing a control can change (moves.after)',
        'needs a number of hours',
      ],
    );
    assert.deepEqual(
      got.ignored.map(i => i.try),
      bad,
      'each is listed as it was given',
    );
  },
);

await c.check('skipping a step sends every move into it where its move for that choice goes', () => {
  const { flow, ignored } = applyTries(expense, [{ kind: 'skip', step: 'finance', as: 'Approve' }]);
  assert.deepEqual(ignored, []);
  assert.deepEqual(part(flow.moves, 'w-big').to, ['pay'], 'over £1,000 goes where Finance’s approval went');
  assert.deepEqual(part(flow.moves, 'w-big').if, part(expense.moves, 'w-big').if, 'on its own condition');
  assert.ok(
    flow.steps.some(s => s.id === 'finance'),
    'the step stays in the flow',
  );
  assert.deepEqual(
    findings(flow).filter(f => f.kind === 'unreachable'),
    [{ kind: 'unreachable', step: 'finance' }],
    'with nothing reaching it',
  );
  assert.equal(pathOf(flow, 'conference'), 'submit > approve > pay');
  assert.equal(run(flow, 'conference').end, 'paid', 'Conference is paid');
  assert.deepEqual(run(flow, 'conference').broken, ['finance-first'], 'with no Finance check, against the rule');
  assert.deepEqual(expense, asGiven);
});

await c.check('the move a skip follows has its own condition dropped, and a choice not made is not taken', () => {
  const { flow } = applyTries(expense, [{ kind: 'skip', step: 'approve', as: 'Approve' }]);
  const into = part(flow.moves, 'w-over-100');
  assert.deepEqual(into.to, ['pay'], 'Submit goes straight to Pay for £100 or more');
  assert.deepEqual(into.if, part(expense.moves, 'w-over-100').if, 'by its own condition');
  assert.deepEqual(
    part(flow.moves, 'w-big').if,
    part(expense.moves, 'w-big').if,
    'the move out of the step is as it was',
  );
  assert.equal(pathOf(flow, 'conference'), 'submit > pay', 'what Approve’s own condition said no longer matters');
  const rejected = applyTries(expense, [{ kind: 'skip', step: 'finance', as: 'Reject' }]).flow;
  assert.deepEqual(part(rejected.moves, 'w-big').to, ['rejected'], 'taken as Reject, it goes where a rejection goes');
  const noChoice = applyTries(expense, [{ kind: 'skip', step: 'pay' }]).flow;
  assert.deepEqual(part(noChoice.moves, 'w-small').to, ['paid'], 'a step with no choice is skipped with none');
  assert.deepEqual(part(noChoice.moves, 'w-finance-ok').to, ['paid']);
});

await c.check('giving a step to someone, then granting them what it needs, takes the finding away', () => {
  const noAuthority = (flow: Flow) => findings(flow).filter(f => f.kind === 'no-authority' && f.step === 'pay');
  assert.deepEqual(noAuthority(expense), [
    { kind: 'no-authority', step: 'pay', person: 'jo', needs: 'Release payments', holders: [] },
  ]);
  const given = applyTries(expense, [{ kind: 'give', step: 'pay', person: 'priya' }]);
  assert.deepEqual(given.ignored, []);
  assert.equal(part(given.flow.steps, 'pay').by, 'priya');
  assert.equal(part(given.flow.steps, 'finance').by, 'jo', 'the others are as they were');
  assert.deepEqual(noAuthority(given.flow), [
    { kind: 'no-authority', step: 'pay', person: 'priya', needs: 'Release payments', holders: [] },
  ]);
  const granted = applyTries(expense, [
    { kind: 'give', step: 'pay', person: 'priya' },
    { kind: 'grant', person: 'priya', authority: 'Release payments' },
  ]);
  assert.deepEqual(granted.ignored, []);
  assert.deepEqual(part(granted.flow.people, 'priya').authority, ['Approve expenses', 'Release payments']);
  assert.deepEqual(noAuthority(granted.flow), [], 'nothing is asked of Priya that she may not do');
  assert.deepEqual(expense, asGiven);
});

await c.check('turning a path off takes the move away, and a case with no other way on stops there', () => {
  const { flow, ignored } = applyTries(expense, [{ kind: 'off', move: 'w-under' }]);
  assert.deepEqual(ignored, []);
  assert.ok(!flow.moves.some(m => m.id === 'w-under'));
  assert.equal(flow.moves.length, expense.moves.length - 1);
  // £99 is under what the other way out of Submit takes, so Team lunch has nowhere to go
  assert.equal(pathOf(flow, 'lunch'), 'submit');
  assert.equal(run(flow, 'lunch').end, undefined);
  assert.equal(pathOf(flow, 'train'), 'submit > approve > pay', 'a case that took another path does as it did');
});

await c.check('telling someone else sends a copy of the message to them, next to the one it copies', () => {
  const { flow, ignored } = applyTries(expense, [{ kind: 'tell', message: 'new', person: 'sam' }]);
  assert.deepEqual(ignored, []);
  assert.deepEqual(
    flow.messages.map(m => m.id),
    ['new', 'new-to-sam', 'with-priya', 'reminder', 'to-finance', 'rejected', 'paid'],
  );
  const copy = part(flow.messages, 'new-to-sam');
  assert.deepEqual({ ...copy, id: 'new', to: 'priya' }, { ...part(expense.messages, 'new'), cards: [] });
  assert.equal(copy.to, 'sam');
  const told = run(flow, 'conference').events.flatMap(e => (e.kind === 'message' && e.to === 'sam' ? [e.subject] : []));
  // the copy sits next to the message it copies in the flow's list, so it goes out just after it
  assert.deepEqual(told, ['New expense to approve', 'Your expense is with Priya', 'Your expense was rejected']);
  assert.equal(run(flow, 'conference').events.filter(e => e.kind === 'message' && e.message === 'new').length, 1);
});

await c.check('a message a reminder sends is copied with the reminder, so that it goes out too', () => {
  const { flow, ignored } = applyTries(expense, [{ kind: 'tell', message: 'reminder', person: 'sam' }]);
  assert.deepEqual(ignored, []);
  assert.deepEqual(
    flow.reminders.map(r => [r.id, r.send, r.after, r.every]),
    [
      ['chase', 'reminder', 72, 24],
      ['chase-to-sam', 'reminder-to-sam', 72, 24],
    ],
  );
  const sent = run(flow, 'away').events.flatMap(e =>
    e.kind === 'message' && e.message.startsWith('reminder') ? [e] : [],
  );
  assert.deepEqual(
    sent.map(e => [e.message, e.to, e.at]),
    [
      ['reminder', 'priya', 72.1],
      ['reminder-to-sam', 'sam', 72.1],
    ],
  );
  assert.match(sent[1]?.text ?? '', /^It has waited 3 days\.$/, 'with the wait filled in');
});

await c.check(
  'a try that names nothing, can’t be done or changes nothing is listed with why, and the rest apply',
  () => {
    const nothing: [Try, string][] = [
      [{ kind: 'skip', step: 'nowhere' }, 'names no step nowhere'],
      [{ kind: 'skip', step: 'submit' }, 'is where every case starts'],
      [{ kind: 'skip', step: 'finance' }, 'has no way on without a choice'],
      [{ kind: 'skip', step: 'finance', as: 'Escalate' }, 'has no way on as Escalate'],
      [{ kind: 'give', step: 'nowhere', person: 'jo' }, 'names no step nowhere'],
      [{ kind: 'give', step: 'pay', person: 'nobody' }, 'needs the id of a person in this flow'],
      [{ kind: 'give', step: 'pay', person: 'jo' }, 'changes nothing'],
      [{ kind: 'off', move: 'nowhere' }, 'names no move nowhere'],
      [{ kind: 'tell', message: 'nowhere', person: 'sam' }, 'names no message nowhere'],
      [{ kind: 'tell', message: 'new', person: 'nobody' }, 'names no person nobody'],
      [{ kind: 'tell', message: 'new', person: 'priya' }, 'already goes to Priya'],
      [{ kind: 'grant', person: 'nobody', authority: 'Pay' }, 'names no person nobody'],
      [{ kind: 'grant', person: 'priya', authority: ' Approve expenses ' }, 'changes nothing'],
      [{ kind: 'grant', person: 'priya', authority: '  ' }, 'changes nothing'],
      [number('steps', 'nowhere', 'takes', 3), 'names no step nowhere'],
    ];
    const got = applyTries(expense, [
      ...nothing.map(([t]) => t),
      { kind: 'off', move: 'w-under' },
      { kind: 'tell', message: 'new', person: 'sam' },
      { kind: 'tell', message: 'new', person: 'sam' },
    ]);
    assert.deepEqual(
      got.ignored.map(i => i.why),
      [...nothing.map(([, why]) => why), 'already goes to Sam'],
      'in the order they came',
    );
    assert.deepEqual(
      got.ignored.map(i => i.try),
      [...nothing.map(([t]) => t), { kind: 'tell', message: 'new', person: 'sam' }],
    );
    assert.ok(!got.flow.moves.some(m => m.id === 'w-under'), 'the ones that could be done were');
    assert.ok(got.flow.messages.some(m => m.id === 'new-to-sam'));
    assert.deepEqual(applyTries(expense, []), { flow: expense, ignored: [] });
  },
);

await c.check('tries apply in order, each to the flow the ones before made', () => {
  const off: Try = { kind: 'off', move: 'w-finance-ok' };
  const skip: Try = { kind: 'skip', step: 'finance', as: 'Approve' };
  const skipFirst = applyTries(expense, [skip, off]);
  assert.deepEqual(skipFirst.ignored, []);
  assert.deepEqual(part(skipFirst.flow.moves, 'w-big').to, ['pay']);
  const offFirst = applyTries(expense, [off, skip]);
  assert.deepEqual(
    offFirst.ignored,
    [{ try: skip, why: 'has no way on as Approve' }],
    'with the way on gone, there is none to skip along',
  );
  assert.deepEqual(part(offFirst.flow.moves, 'w-big').to, ['finance']);
  // a skipped step stays in the flow, so giving it to someone either side of the skip is not refused
  const give: Try = { kind: 'give', step: 'pay', person: 'priya' };
  const skipPay: Try = { kind: 'skip', step: 'pay' };
  const giveThenSkip = applyTries(expense, [give, skipPay]);
  const skipThenGive = applyTries(expense, [skipPay, give]);
  assert.deepEqual([giveThenSkip.ignored, skipThenGive.ignored], [[], []]);
  assert.deepEqual(giveThenSkip.flow, skipThenGive.flow);
  assert.equal(part(giveThenSkip.flow.steps, 'pay').by, 'priya');
  assert.deepEqual(part(giveThenSkip.flow.moves, 'w-under').to, ['paid']);
});

await c.check('each try is said in words, with what it was', () => {
  const said = (t: Try) => tryText(t, expense);
  assert.deepEqual(said(number('moves', 'w-big', 'value', 5000)), {
    what: 'Finance checks over £5,000',
    was: 'Was over £1,000',
  });
  assert.deepEqual(said(number('moves', 'w-small', 'value', 5000)), {
    what: 'Pay £5,000 or less',
    was: 'Was £1,001 or less',
  });
  assert.deepEqual(said(number('reminders', 'chase', 'after', 48)), {
    what: 'Remind Priya after 2 days',
    was: 'Was 3 days',
  });
  assert.deepEqual(said(number('reminders', 'chase', 'every', 12)), {
    what: 'Remind Priya every 12 h',
    was: 'Was every 1 day',
  });
  assert.deepEqual(said(number('steps', 'finance', 'takes', 48)), {
    what: 'Finance checks takes 2 days',
    was: 'Was 1 day 1 h',
  });
  assert.deepEqual(said({ kind: 'skip', step: 'finance' }), { what: 'Skip Finance checks', was: 'Was done by Jo' });
  assert.equal(said({ kind: 'skip', step: 'finance', as: 'Approve' }).what, 'Skip Finance checks as Approve');
  assert.deepEqual(said({ kind: 'give', step: 'pay', person: 'priya' }), {
    what: 'Pay done by Priya',
    was: 'Was done by Jo',
  });
  assert.deepEqual(said({ kind: 'off', move: 'w-under' }), {
    what: 'No path from Submit expense to Pay',
    was: 'Was taken when Amount is under £100',
  });
  assert.deepEqual(said({ kind: 'off', move: 'w-finance-ok' }), {
    what: 'No path from Finance checks to Pay',
    was: 'Was taken on Approve',
  });
  assert.deepEqual(said({ kind: 'off', move: 'w-paid' }), {
    what: 'No path from Pay to Paid',
    was: 'Was always taken',
  });
  assert.deepEqual(said({ kind: 'tell', message: 'new', person: 'sam' }), {
    what: 'Also tell Sam: New expense to approve',
    was: 'Was sent only to Priya',
  });
  assert.deepEqual(said({ kind: 'grant', person: 'priya', authority: 'Release payments' }), {
    what: 'Priya may Release payments',
    was: 'Had Approve expenses',
  });
  assert.equal(said({ kind: 'grant', person: 'sam', authority: 'Release payments' }).was, 'Had no authority');
});

await c.check('a try that names nothing in the flow is said by the ids it names', () => {
  const said = (t: Try) => tryText(t, expense);
  assert.deepEqual(said({ kind: 'skip', step: 'nowhere' }), { what: 'Skip nowhere', was: '' });
  assert.deepEqual(said({ kind: 'off', move: 'nowhere' }), { what: 'No path nowhere', was: '' });
  assert.deepEqual(said({ kind: 'tell', message: 'nowhere', person: 'sam' }), {
    what: 'Also tell Sam: nowhere',
    was: '',
  });
  assert.deepEqual(said({ kind: 'grant', person: 'nobody', authority: 'Pay' }), { what: 'nobody may Pay', was: '' });
  assert.deepEqual(said(number('moves', 'w-paid', 'value', 5)), { what: 'moves w-paid value 5', was: '' });
  assert.deepEqual(said(number('steps', 'nowhere', 'takes', 5)), { what: 'steps nowhere takes 5', was: '' });
});

c.done();
