// What the views say while the person tries changes on the expense flow, with no app: the scorecard before → after, what each
// case did against what it did before (the path it had, the outcome and time struck, the check in the rules' words), what each
// person carries before and now, which try brought a rule that was not broken before, and what the forms take: the numbers a
// person can change, in days and hours as hoursText writes them. How it is drawn is in processTry.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import type { Try } from '../src/kit/process/engine/tries.ts';
import {
  amountFrom,
  authorities,
  chosen,
  daysAndHours,
  hoursFrom,
  messagesOf,
  pathsOf,
  skippable,
  targets,
} from '../src/kit/process/views/tryOptions.ts';
import { runAll, type Tried, tryOut } from '../src/kit/process/views/tryRun.ts';
import { caseNotes, conflictText, roleWas, scorecard } from '../src/kit/process/views/tryWords.ts';
import { checks } from './support/checks.ts';

const parsed = parseFlow(JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8')));
if (parsed.kind === 'bad') assert.fail(`the flow doesn't read:\n  ${parsed.errors.join('\n  ')}`);
const expense: Flow = parsed.flow;
const before = runAll(expense);

const number = (id: string, value: number): Try => ({ kind: 'number', part: 'moves', id, field: 'value', value });
const list = (...tries: Try[]): Tried[] => tries.map((t, key) => ({ key, try: t, withRule: false }));
const noteOf = (trial: ReturnType<typeof tryOut>, id: string) => {
  const note = caseNotes(trial).get(id);
  if (!note) assert.fail(`no note for ${id}`);
  return note;
};
const entryOf = (trial: ReturnType<typeof tryOut>, n: number) => {
  const entry = trial.entries[n];
  if (!entry) assert.fail(`no try ${n}`);
  return entry;
};
const RULE = 'Over £1,000 is paid only after finance approves.';

const c = checks();

await c.check(
  'with nothing tried the flow after is the flow before, and nothing changed, nothing goes against a rule',
  () => {
    const trial = tryOut(before, []);
    assert.equal(trial.after, before, 'not run again');
    assert.deepEqual(trial.entries, []);
    assert.deepEqual(trial.conflicts, []);
    assert.ok(trial.changes.every(x => x.check === 'holds' || x.check === 'still-breaks'));
  },
);

await c.check('the scorecard says each number before → after, and which got worse', () => {
  // Conference at £1,250 goes to Pay once the move to Finance and the move to Pay both reach past it: a second rule break
  const trial = tryOut(before, list(number('w-big', 5000), number('w-small', 5000)));
  const cards = Object.fromEntries(scorecard(trial).map(k => [k.label, k]));
  assert.deepEqual(Object.keys(cards), [
    'Typical case takes',
    'Handovers per case',
    'Longest Sam hears nothing',
    'Rule breaks',
  ]);
  assert.deepEqual(cards['Rule breaks'], { label: 'Rule breaks', was: '1', now: '2', changed: true, worse: true });
  assert.equal(cards['Typical case takes']?.was, '3 days 6 min');
  assert.equal(cards['Typical case takes']?.changed, false, 'the middle case did not move');
  assert.equal(cards['Longest Sam hears nothing']?.was, '6 days');
});

await c.check('a case that stops short of an end adds a card, only when some case does', () => {
  const trial = tryOut(before, list({ kind: 'off', move: 'w-under' }));
  const stops = scorecard(trial).find(k => k.label === 'Cases that stop short');
  assert.deepEqual(stops, { label: 'Cases that stop short', was: '0', now: '1', changed: true, worse: true });
  const hand = scorecard(tryOut(before, list({ kind: 'give', step: 'pay', person: 'priya' })));
  assert.equal(
    hand.some(k => k.label === 'Cases that stop short'),
    false,
  );
  assert.deepEqual(
    hand.find(k => k.label === 'Handovers per case'),
    { label: 'Handovers per case', was: '1.8', now: '1.2', changed: true, worse: false },
    'a handover is a move to a step someone else does: 11 over 6 cases, then 7',
  );
});

await c.check(
  'Conference now goes to Pay: its path was via Finance, its outcome and time struck, and it now breaks the rule',
  () => {
    const trial = tryOut(before, list(number('w-big', 5000), number('w-small', 5000)));
    assert.deepEqual(noteOf(trial, 'conference'), {
      changed: true,
      path: '(was via Finance checks)',
      outcome: 'Rejected',
      took: '2 days 1 h 6 min',
      check: { lines: [`Now breaks “${RULE}”`], tone: 'bad' },
      waited: undefined,
    });
    assert.deepEqual(noteOf(trial, 'taxi').check.lines, [`Still breaks “${RULE}”`], 'Taxi broke it before');
    assert.equal(noteOf(trial, 'taxi').changed, false);
    assert.deepEqual(noteOf(trial, 'lunch'), {
      changed: false,
      path: '',
      outcome: '',
      took: '',
      check: { lines: ['Holds, as before'], tone: 'good' },
      waited: undefined,
    });
  },
);

await c.check('a path turned off stops the case where it stood, and says at which step', () => {
  const trial = tryOut(before, list({ kind: 'off', move: 'w-under' }));
  const note = noteOf(trial, 'lunch');
  assert.deepEqual(note.check, { lines: ['Stops at Submit expense: no way on'], tone: 'bad' });
  assert.equal(note.path, '(was via Pay)');
  assert.equal(note.outcome, 'Paid');
  assert.equal(note.changed, true);
});

await c.check('a rule that stops being broken is said, and is good', () => {
  // Taxi is approved by Finance too, so that sending it there ends it
  const approved: Flow = {
    ...expense,
    cases: expense.cases.map(k => (k.id === 'taxi' ? { ...k, choices: { ...k.choices, finance: ['Approve'] } } : k)),
  };
  const trial = tryOut(runAll(approved), list(number('w-small', 1000)));
  assert.deepEqual(noteOf(trial, 'taxi').check, { lines: [`No longer breaks “${RULE}”`], tone: 'good' });
  assert.equal(noteOf(trial, 'taxi').changed, true);
  const rules = scorecard(trial).find(k => k.label === 'Rule breaks');
  assert.deepEqual(rules, { label: 'Rule breaks', was: '1', now: '0', changed: true, worse: false });
  // sent to Finance with no one there to approve it, it stops instead, which says more than a rule
  const stuck = tryOut(before, list(number('w-small', 1000)));
  assert.deepEqual(noteOf(stuck, 'taxi').check, { lines: ['Stops at Finance checks: no way on'], tone: 'bad' });
});

await c.check('a case sent round and round says which step it was reached too often at', () => {
  const read = parseFlow({
    v: 1,
    name: 'Loop',
    people: [{ id: 'p', name: 'Pat', role: 'Clerk' }],
    fields: [{ id: 'n', label: 'N', type: 'number' }],
    steps: [
      { id: 'a', name: 'A', by: 'p', takes: 1 },
      { id: 'b', name: 'B', by: 'p', takes: 1 },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    moves: [
      { id: 'ab', from: 'a', to: 'b' },
      { id: 'bd', from: 'b', to: 'done', if: { field: 'n', op: '>', value: 2 } },
      { id: 'ba', from: 'b', to: 'a' },
    ],
    cases: [{ id: 'k', name: 'K', values: { n: 3 } }],
  });
  if (read.kind === 'bad') assert.fail(read.errors.join());
  const trial = tryOut(runAll(read.flow), list(number('bd', 5)));
  assert.deepEqual(noteOf(trial, 'k').check, { lines: ['Stops at A: reached too often'], tone: 'bad' });
  assert.equal(noteOf(trial, 'k').outcome, 'Done');
});

await c.check('a case that waited more or less with someone says so, and what it was', () => {
  const remind = (after: number): Try => ({
    kind: 'number',
    part: 'reminders',
    id: 'chase',
    field: 'after',
    value: after,
  });
  const sooner = noteOf(tryOut(before, list(remind(48))), 'away');
  assert.equal(sooner.waited, 'Waited 2 days with Priya, was 3 days');
  assert.equal(sooner.changed, true);
  assert.equal(noteOf(tryOut(before, list(remind(72))), 'away').changed, false, 'the same reminder is no change');
  // a reminder after 200 hours is never sent: Priya answers at 96 hours
  assert.equal(
    noteOf(tryOut(before, list(remind(200))), 'away').waited,
    'No longer waits past a reminder, was 3 days with Priya',
  );
});

await c.check('the try that brought a rule is the latest without which the rule is not new', () => {
  // w-small to 5000 is what lets £1,250 past Finance; w-big alone only leaves Conference with nowhere to go
  const last = tryOut(before, list(number('w-big', 5000), number('w-small', 5000)));
  assert.deepEqual(last.conflicts, [{ entry: 1, rules: [RULE] }]);
  const first = tryOut(before, list(number('w-small', 5000), number('w-big', 5000)));
  assert.deepEqual(first.conflicts, [{ entry: 0, rules: [RULE] }], 'the first one, though it is not the last');
  assert.equal(
    conflictText(entryOf(last, 1), [RULE]),
    `“Pay £5,000 or less” goes against a rule on the board: “${RULE}”`,
  );
  // dropping it takes the conflict with it, and so does the person saying the rule is to change
  assert.deepEqual(tryOut(before, list(number('w-big', 5000))).conflicts, []);
  assert.deepEqual(
    tryOut(before, [
      { key: 0, try: number('w-big', 5000), withRule: false },
      { key: 1, try: number('w-small', 5000), withRule: true },
    ]).conflicts,
    [],
  );
});

await c.check('a try that does nothing is listed with why and leaves the flow as it was', () => {
  const trial = tryOut(before, list({ kind: 'skip', step: 'submit' }));
  assert.deepEqual(
    trial.entries.map(e => [e.what, e.why]),
    [['Skip Submit expense', 'is where every case starts']],
  );
  assert.equal(trial.after, before, 'nothing to run again');
});

await c.check('each try is said as the flow the ones before it made has it', () => {
  const trial = tryOut(before, list(number('w-big', 5000), number('w-big', 8000)));
  assert.deepEqual(
    trial.entries.map(e => [e.what, e.was]),
    [
      ['Finance checks over £5,000', 'Was over £1,000'],
      ['Finance checks over £8,000', 'Was over £5,000'],
    ],
  );
});

await c.check('a cell of a role says what it said before when a try changed it', () => {
  const trial = tryOut(before, list({ kind: 'give', step: 'pay', person: 'priya' }));
  const was = roleWas(trial);
  assert.deepEqual(was.get('sam'), {});
  assert.deepEqual(was.get('priya'), { steps: 'Manager approves', time: '1 day 8 h' });
  assert.deepEqual(was.get('jo'), { steps: 'Finance checks, Pay', time: '1 day 20 h 10 min' });
  const granted = roleWas(tryOut(before, list({ kind: 'grant', person: 'sam', authority: 'Approve expenses' })));
  assert.deepEqual(granted.get('sam'), { authority: '' }, 'Sam had none, and now has one');
});

await c.check('the numbers a person can change are named by the flow, with what they are now', () => {
  const found = targets(expense).map(t => [t.key, t.label, t.unit, t.now]);
  assert.deepEqual(found.slice(2, 6), [
    ['moves.w-small.value', 'Manager approves → Pay, after Approve, when Amount is £1,001 or less', 'amount', 1001],
    [
      'moves.w-big.value',
      'Manager approves → Finance checks, after Approve, when Amount is over £1,000',
      'amount',
      1000,
    ],
    ['reminders.chase.after', 'Remind Priya after (now 3 days)', 'hours', 72],
    ['reminders.chase.every', 'Remind Priya every (now 1 day)', 'hours', 24],
  ]);
  assert.deepEqual(
    targets(expense).find(t => t.key === 'steps.finance.takes')?.label,
    'Finance checks takes (now 1 day 1 h)',
  );
  const small = targets(expense).find(t => t.key === 'moves.w-small.value');
  assert.deepEqual([small?.noun, small?.prefix], ['Amount', '£']);
  assert.deepEqual(small?.make(5000), { kind: 'number', part: 'moves', id: 'w-small', field: 'value', value: 5000 });
});

await c.check('hours are typed as days and hours, an amount as itself, and a picker keeps only what it offers', () => {
  assert.deepEqual(daysAndHours(72), { days: '3', hours: '0' });
  assert.deepEqual(daysAndHours(25.5), { days: '1', hours: '1.5' });
  assert.deepEqual(daysAndHours(6), { days: '', hours: '6' });
  assert.deepEqual(daysAndHours(undefined), { days: '', hours: '' });
  assert.equal(hoursFrom('2', '4'), 52);
  assert.equal(hoursFrom('', '6'), 6);
  assert.equal(hoursFrom('1', ''), 24);
  assert.equal(hoursFrom('', ''), undefined, 'nothing typed is no number');
  assert.equal(hoursFrom('x', '1'), undefined);
  assert.equal(amountFrom('5000'), 5000);
  assert.equal(amountFrom(' '), undefined);
  assert.equal(amountFrom('five'), undefined);
  const options = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
  ];
  assert.equal(chosen('b', options), 'b');
  assert.equal(chosen('', options), 'a', 'the first until one is picked');
  assert.equal(chosen('gone', options), 'a', 'and when the one picked is no longer there');
  assert.equal(chosen('x', []), '');
});

await c.check('the pickers list names with who does what, never ids', () => {
  assert.deepEqual(
    skippable(expense).map(o => o.label),
    ['Manager approves · Priya', 'Finance checks · Jo', 'Pay · Jo'],
    'the first step is every case’s start, so it can’t be skipped',
  );
  assert.equal(pathsOf(expense).length, expense.moves.length);
  assert.equal(pathsOf(expense)[0]?.label, 'Submit expense → Pay, when Amount is under £100');
  assert.equal(messagesOf(expense)[0]?.label, 'New expense to approve · to Priya');
  assert.deepEqual(authorities(expense), ['Approve expenses', 'Approve over £1,000', 'Release payments']);
});

c.done();
console.log('TRY WORDS OK');
