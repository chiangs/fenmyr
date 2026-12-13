// Which of the tries a build made, with no app: readTries reads the list a window sends the host, each kind as the panel makes
// it and nothing else, and triesMade compares the flow before a build with the flow after it, each as the controls set them.
// On the expense flow with its parts given the cards they would come from: a number is made when the part has the value the
// try leaves, a skipped step has no move into it, a step started sooner has each way on from the step it starts after also
// going to it, a step is done by the person it was given to, a path turned off is no longer there, a message goes to the
// person it is told to, and the person holds the authority. A part the build replaced under another id is found by its
// cards. A try that does nothing to the flow before is in neither list, tries on one field agree on the last, and the flows
// given are never changed.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { readTries } from '../src/kit/process/engine/readTries.ts';
import { applyTries, type Try } from '../src/kit/process/engine/tries.ts';
import { triesMade } from '../src/kit/process/engine/triesMade.ts';
import { controlValues, withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { checks } from './support/checks.ts';
import { expenseCards } from './support/expenseCards.ts';
import { readFlow } from './support/readFlow.ts';

// each part has the ids of the cards it comes from: a step or a person its own, a move the two its wire joins
const carded = expenseCards();
const expense: Flow = readFlow(carded);
const given = structuredClone(expense);

const number = (
  part: 'moves' | 'reminders' | 'steps',
  id: string,
  field: 'value' | 'after' | 'every' | 'takes',
  value: number,
): Try => ({ kind: 'number', part, id, field, value });
const BIG = number('moves', 'w-big', 'value', 5000);
const SKIP: Try = { kind: 'skip', step: 'approve', as: 'Approve' };
const SOONER: Try = { kind: 'sooner', step: 'pay', after: 'submit' };
const GIVE: Try = { kind: 'give', step: 'pay', person: 'priya' };
const OFF: Try = { kind: 'off', move: 'w-reject' };
const TELL: Try = { kind: 'tell', message: 'paid', person: 'priya' };
const GRANT: Try = { kind: 'grant', person: 'sam', authority: 'Approve expenses' };
const made = (t: Try) => applyTries(expense, [t]).flow;
const verdict = (tries: Try[], after: Flow) => {
  const got = triesMade(expense, tries, after);
  return { made: got.made, missed: got.missed };
};
const part = <T extends { id: string }>(items: T[], id: string): T => {
  const x = items.find(y => y.id === id);
  if (!x) assert.fail(`no ${id}`);
  return x;
};
// the flow with `id`'s part under another id, as a build that wrote it again would have it
const renamed = <K extends 'moves' | 'steps' | 'people'>(flow: Flow, key: K, id: string, now: string): Flow => ({
  ...flow,
  [key]: flow[key].map(x => (x.id === id ? { ...x, id: now } : x)),
});

const c = checks();

await c.check('readTries reads each kind as the panel makes it, and the list it is given as a list', () => {
  const tries: Try[] = [
    BIG,
    number('reminders', 'chase', 'after', 48),
    number('reminders', 'chase', 'every', 12),
    number('steps', 'pay', 'takes', 4),
    SKIP,
    { kind: 'skip', step: 'approve' },
    SOONER,
    GIVE,
    OFF,
    TELL,
    GRANT,
  ];
  assert.deepEqual(readTries(JSON.parse(JSON.stringify(tries))), tries);
  assert.deepEqual(readTries([]), []);
  assert.deepEqual(readTries([{ ...BIG, extra: 1 }]), [BIG], 'a field that is not one of a try’s is left out');
});

await c.check('readTries reads nothing that is not a list of tries, and no number the controls can’t set', () => {
  const bad: unknown[] = [
    null,
    'skip',
    { kind: 'skip', step: 'approve' },
    {},
    [null],
    [[]],
    [{ kind: 'jump', step: 'approve' }],
    [{ kind: 'skip' }],
    [{ kind: 'skip', step: '' }],
    [{ kind: 'skip', step: 'approve', as: 5 }],
    [{ kind: 'sooner', step: 'pay' }],
    [{ kind: 'sooner', step: 'pay', after: '' }],
    [{ kind: 'give', step: 'pay' }],
    [{ kind: 'off', move: 7 }],
    [{ kind: 'tell', message: 'paid' }],
    [{ kind: 'grant', person: 'sam', authority: '' }],
    [{ kind: 'number', part: 'moves', id: 'w-big', field: 'value' }],
    [{ kind: 'number', part: 'moves', id: 'w-big', field: 'value', value: '5000' }],
    [{ kind: 'number', part: 'moves', id: 'w-big', field: 'value', value: Number.NaN }],
    [{ kind: 'number', part: 'moves', id: 'w-big', field: 'value', value: Number.POSITIVE_INFINITY }],
    [{ kind: 'number', part: 'moves', id: '', field: 'value', value: 1 }],
    [{ kind: 'number', part: 'people', id: 'sam', field: 'value', value: 1 }],
    [{ kind: 'number', part: 'moves', id: 'w-big', field: 'takes', value: 1 }],
    [{ kind: 'number', part: 'steps', id: 'pay', field: 'after', value: 1 }],
    [BIG, { kind: 'off' }],
  ];
  for (const x of bad) assert.strictEqual(readTries(x), null, JSON.stringify(x));
});

await c.check('a number is made when the part has the value, and missed when it has another or none', () => {
  assert.deepEqual(verdict([BIG], made(BIG)), { made: [BIG], missed: [] });
  assert.deepEqual(verdict([BIG], expense), { made: [], missed: [BIG] }, 'a build that changed nothing');
  assert.deepEqual(verdict([BIG], withTweaks(expense, { 'flow.moves.w-big.value': 4000 }).flow).missed, [BIG]);
  const gone: Flow = { ...expense, moves: expense.moves.filter(m => m.id !== 'w-big') };
  assert.deepEqual(verdict([BIG], gone).missed, [BIG], 'a part the build dropped');
  const [after, every, takes] = [
    number('reminders', 'chase', 'after', 48),
    number('reminders', 'chase', 'every', 12),
    number('steps', 'pay', 'takes', 4),
  ];
  const hours = [after, every, takes];
  assert.deepEqual(verdict(hours, applyTries(expense, hours).flow), { made: hours, missed: [] });
  const some = applyTries(expense, [after]).flow;
  assert.deepEqual(verdict(hours, some), { made: [after], missed: [every, takes] });
});

await c.check('a move the build replaced under a new id with the same cards still counts as made', () => {
  const after = renamed(made(BIG), 'moves', 'w-big', 'approve-to-finance');
  assert.deepEqual(part(after.moves, 'approve-to-finance').cards, part(expense.moves, 'w-big').cards);
  assert.deepEqual(verdict([BIG], after), { made: [BIG], missed: [] });
  const other = {
    ...after,
    moves: after.moves.map(m => (m.id === 'approve-to-finance' ? { ...m, cards: ['other'] } : m)),
  };
  assert.deepEqual(
    verdict([BIG], other),
    { made: [], missed: [BIG] },
    'made from other cards, it is no longer that part',
  );
  const wrong = renamed(
    withTweaks(expense, { 'flow.moves.w-big.value': 4000 }).flow,
    'moves',
    'w-big',
    'approve-to-finance',
  );
  assert.deepEqual(verdict([BIG], wrong).missed, [BIG], 'and with the wrong value it is missed under its new id too');
});

await c.check('a skipped step is made when no move leads into it', () => {
  assert.deepEqual(verdict([SKIP], made(SKIP)), { made: [SKIP], missed: [] });
  assert.deepEqual(verdict([SKIP], expense), { made: [], missed: [SKIP] });
  const without: Flow = {
    ...expense,
    steps: expense.steps.filter(s => s.id !== 'approve'),
    moves: made(SKIP).moves.filter(m => m.from !== 'approve'),
  };
  assert.deepEqual(verdict([SKIP], without), { made: [SKIP], missed: [] }, 'a step the build took out, with its moves');
  // the same step written again under another id, with the moves into it as they were
  const again: Flow = {
    ...renamed(expense, 'steps', 'approve', 'manager'),
    moves: expense.moves.map(m => ({
      ...m,
      from: m.from === 'approve' ? 'manager' : m.from,
      to: m.to.map(to => (to === 'approve' ? 'manager' : to)),
    })),
  };
  assert.deepEqual(verdict([SKIP], again), { made: [], missed: [SKIP] }, 'found by its cards, and still reached');
});

await c.check('a step started sooner is made when each way on from the step before it also goes to it', () => {
  assert.deepEqual(verdict([SOONER], made(SOONER)), { made: [SOONER], missed: [] });
  // Submit already goes to Pay for under £100, and that alone does not start it for the rest
  assert.deepEqual(verdict([SOONER], expense), { made: [], missed: [SOONER] });
  const some: Flow = {
    ...expense,
    moves: expense.moves.map(m => (m.id === 'w-over-100' ? { ...m, to: [...m.to, 'pay'] } : m)),
  };
  assert.deepEqual(verdict([SOONER], some), { made: [SOONER], missed: [] }, 'whatever else the build changed');
  const one: Flow = {
    ...expense,
    moves: made(SOONER).moves.map(m => (m.id === 'w-under' ? { ...m, to: ['approve'] } : m)),
  };
  assert.deepEqual(verdict([SOONER], one), { made: [], missed: [SOONER] }, 'a way on that does not start it');
  const again = renamed(made(SOONER), 'steps', 'pay', 'pay-out');
  assert.deepEqual(verdict([SOONER], again), { made: [SOONER], missed: [] }, 'found by its cards');
  assert.deepEqual(verdict([SOONER], { ...expense, steps: expense.steps.filter(s => s.id !== 'pay') }).missed, [
    SOONER,
  ]);
});

await c.check('a step given to someone is made when they do it, wherever the build put the step', () => {
  assert.deepEqual(verdict([GIVE], made(GIVE)), { made: [GIVE], missed: [] });
  assert.deepEqual(verdict([GIVE], expense), { made: [], missed: [GIVE] });
  const again = renamed(made(GIVE), 'steps', 'pay', 'pay-out');
  assert.deepEqual(verdict([GIVE], again), { made: [GIVE], missed: [] }, 'found by its cards');
  assert.deepEqual(verdict([GIVE], { ...expense, steps: expense.steps.filter(s => s.id !== 'pay') }).missed, [GIVE]);
});

await c.check('a path turned off is made when no move goes the same way on the same choice and condition', () => {
  assert.deepEqual(verdict([OFF], made(OFF)), { made: [OFF], missed: [] });
  assert.deepEqual(verdict([OFF], expense), { made: [], missed: [OFF] });
  const again = renamed(expense, 'moves', 'w-reject', 'reject');
  assert.deepEqual(verdict([OFF], again).missed, [OFF], 'the same path under another id is still there');
  const changed: Flow = {
    ...expense,
    moves: expense.moves.map(m => (m.id === 'w-reject' ? { ...m, choice: 'No' } : m)),
  };
  assert.deepEqual(verdict([OFF], changed), { made: [OFF], missed: [] }, 'another choice is not that path');
});

await c.check('a message told to someone is made when a message with its subject goes to them', () => {
  assert.deepEqual(verdict([TELL], made(TELL)), { made: [TELL], missed: [] });
  assert.deepEqual(verdict([TELL], expense), { made: [], missed: [TELL] });
  const own: Flow = {
    ...expense,
    messages: [...expense.messages, { ...part(expense.messages, 'paid'), id: 'paid-priya', to: 'priya' }],
  };
  assert.deepEqual(verdict([TELL], own), { made: [TELL], missed: [] }, 'whatever its id');
  const other: Flow = {
    ...own,
    messages: own.messages.map(m => (m.id === 'paid-priya' ? { ...m, subject: 'Done' } : m)),
  };
  assert.deepEqual(verdict([TELL], other).missed, [TELL], 'with another subject it is another message');
});

await c.check('an authority is made when the person holds it', () => {
  assert.deepEqual(verdict([GRANT], made(GRANT)), { made: [GRANT], missed: [] });
  assert.deepEqual(verdict([GRANT], expense), { made: [], missed: [GRANT] });
  assert.deepEqual(
    verdict([GRANT], renamed(made(GRANT), 'people', 'sam', 'sam-b')).made,
    [GRANT],
    'found by its cards',
  );
});

await c.check('a try that does nothing to the flow before is in neither list', () => {
  const first: Try = { kind: 'skip', step: 'submit' };
  const none: Try = { kind: 'skip', step: 'nowhere' };
  const already: Try = { kind: 'tell', message: 'new', person: 'priya' };
  const same = number('moves', 'w-big', 'value', 1000);
  assert.deepEqual(verdict([first, none, already, same, BIG], expense), { made: [], missed: [BIG] });
});

await c.check('tries made in order are checked against the flow they leave, and each is made or missed alone', () => {
  const both = [BIG, SKIP];
  assert.deepEqual(verdict(both, applyTries(expense, both).flow), { made: both, missed: [] });
  assert.deepEqual(verdict(both, made(BIG)), { made: [BIG], missed: [SKIP] });
  assert.deepEqual(verdict(both, made(SKIP)), { made: [SKIP], missed: [BIG] });
  // two numbers on one field: the last wins, so both are made with its value, and neither with the first's
  const first = number('moves', 'w-big', 'value', 3000);
  const second = number('moves', 'w-big', 'value', 5000);
  assert.deepEqual(verdict([first, second], made(second)), { made: [first, second], missed: [] });
  assert.deepEqual(verdict([first, second], made(first)).missed, [first, second]);
});

await c.check('the flows it is given are as they were', () => {
  triesMade(expense, [BIG, SKIP, SOONER, GIVE, OFF, TELL, GRANT], made(BIG));
  assert.deepEqual(expense, given);
});

await c.check('controlValues is the value of each control, and nothing from what is not a set of controls', () => {
  const saved = {
    'flow.moves.w-big.value': { kind: 'number', label: 'Limit', value: 1000 },
    cases: { kind: 'custom', value: null },
    odd: 3,
  };
  assert.deepEqual(controlValues(saved), { 'flow.moves.w-big.value': 1000, cases: null, odd: undefined });
  for (const x of [null, undefined, 'x', [], 4]) assert.deepEqual(controlValues(x), {});
  const flow = withTweaks(expense, controlValues({ 'flow.moves.w-big.value': { value: 5000 } })).flow;
  assert.deepEqual(part(flow.moves, 'w-big').if, { kind: 'field', field: 'amount', op: '>', value: 5000 });
});

c.done();
console.log('FLOW TRIES MADE OK');
