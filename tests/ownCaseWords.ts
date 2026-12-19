// The person's own cases with no app (src/kit/process/engine/ownCases.ts and views/ownWords.ts): the reader of
// checks/cases.json keeps what reads and refuses or trims the rest, each case is run on the flow and judged against the end
// the person expects, a case naming a step or field the flow lost runs without it and says so while keeping it, and the
// note for Myra and Simulate's line say what is wrong in plain words.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { checkOwn, doubtOf, newOwnCase, type OwnCase, readOwnCases } from '../src/kit/process/engine/ownCases.ts';
import { doubtLine, lostLine, myraNote, verdictLine } from '../src/kit/process/views/ownWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { raw } from './support/simWorld.ts';

const c = checks();
const expense = readFlow(raw('expense'));
const pilots = readFlow(raw('pilots'));

const own = (o: Partial<OwnCase> & { id: string }): OwnCase => ({
  name: o.id,
  values: {},
  choices: {},
  takes: {},
  cards: [],
  keepsRules: false,
  ...o,
});
const one = (flow: Flow, k: OwnCase) => {
  const [got] = checkOwn(flow, [k]);
  assert.ok(got);
  return got;
};
// the expense flow with its moves changed by `change`, as a build that misread a wire writes it
const withMoves = (change: (m: Flow['moves'][number]) => Flow['moves'][number]): Flow => ({
  ...expense,
  moves: expense.moves.map(change),
});

await c.check('the reader keeps the cases that read, each id once, and says how many it left out', () => {
  const good = { id: 'own-1', name: 'Big', values: { amount: 1500 }, choices: { approve: ['Approve'] } };
  const read = readOwnCases([
    good,
    { ...good, name: 'Same id again' },
    { id: '../x', name: 'Bad id' },
    { id: 'own-2', name: '' },
    { id: 'own-3', name: 'Odd value', values: { amount: { a: 1 } } },
    { id: 'own-4', name: 'Odd end', expect: { end: 'paid' } },
    { id: 'own-5', name: 'Odd rule', keepsRules: 'yes' },
    { id: 'own-6', name: 'Odd choice', choices: { approve: [] } },
    7,
    { id: 'own-7', name: 'Fine', expect: { end: 'paid', name: 'Paid' }, keepsRules: true, takes: { pay: 2 } },
  ]);
  assert.deepStrictEqual(
    read.cases.map(k => k.id),
    ['own-1', 'own-7'],
  );
  assert.strictEqual(read.refused, 8);
  assert.deepStrictEqual(read.cases[0], { ...own({ ...good }), keepsRules: false });
  assert.deepStrictEqual(read.cases[1]?.expect, { end: 'paid', name: 'Paid' });
  assert.strictEqual(read.cases[1]?.keepsRules, true);
  assert.deepStrictEqual(readOwnCases({ cases: [] }), { cases: [], refused: 1 }, 'what is not a list has none');
  const many = Array.from({ length: 250 }, (_, i) => ({ id: `own-${i}`, name: `Case ${i}` }));
  const capped = readOwnCases(many);
  assert.strictEqual(capped.cases.length, 200, 'at most 200');
  assert.strictEqual(capped.refused, 50);
  const long = readOwnCases([{ id: 'own-1', name: 'x'.repeat(201) }]);
  assert.strictEqual(long.cases.length, 0, 'a name past 200 characters does not read');
});

await c.check('a new case has an id and a name no own case has, and no end chosen', () => {
  const first = newOwnCase([]);
  assert.deepStrictEqual([first.id, first.name, first.expect], ['own-1', 'Your case', undefined]);
  const second = newOwnCase([first]);
  assert.deepStrictEqual([second.id, second.name], ['own-2', 'Your case 2']);
});

await c.check('a case that ends where the person expects is as expected, and one that ends elsewhere is not', () => {
  const big = own({
    id: 'big',
    name: 'Big claim',
    values: { amount: 1500 },
    choices: { approve: ['Approve'], finance: ['Approve'] },
  });
  const right = one(expense, { ...big, expect: { end: 'paid', name: 'Paid' } });
  assert.deepStrictEqual(right.verdict, { kind: 'expected' });
  assert.deepStrictEqual(verdictLine(expense, right), { ok: true, text: 'As expected: ended at Paid.' });
  assert.strictEqual(myraNote(expense, right), undefined, 'nothing to tell Myra');
  const wrong = one(expense, { ...big, expect: { end: 'rejected', name: 'Rejected' } });
  assert.deepStrictEqual(wrong.verdict, { kind: 'elsewhere', ended: 'paid' });
  assert.deepStrictEqual(verdictLine(expense, wrong), {
    ok: false,
    text: 'Not as expected: ended at Paid, you expected Rejected.',
  });
  assert.strictEqual(
    myraNote(expense, wrong),
    'My case ‘Big claim’ (Amount £1,500; Priya: Approve; Jo: Approve) ends at Paid, but I expect it to end at Rejected. It goes Submit expense → Manager approves → Finance checks → Pay.',
  );
  const unsaid = one(expense, big);
  assert.deepStrictEqual(unsaid.verdict, { kind: 'unsaid' });
  assert.strictEqual(verdictLine(expense, unsaid).text, 'Choose the end you expect it to reach.');
  assert.deepStrictEqual(doubtOf([right, wrong, unsaid]), { off: 1, of: 2 }, 'one with no end chosen is not counted');
});

await c.check('a build that misreads a wire turns an own case from as expected to not, with the rule it broke', () => {
  const big = own({
    id: 'big',
    name: 'Big claim',
    values: { amount: 1500 },
    choices: { approve: ['Approve'], finance: ['Approve'] },
    expect: { end: 'paid', name: 'Paid' },
    keepsRules: true,
  });
  assert.deepStrictEqual(one(expense, big).verdict, { kind: 'expected' });
  assert.strictEqual(verdictLine(expense, one(expense, big)).text, 'As expected: ended at Paid, keeping every rule.');
  // the big claims go straight to Pay, as if the wire to Finance had been read as a wire to Pay
  const misread = withMoves(m => (m.id === 'w-big' ? { ...m, to: ['pay'] } : m));
  const got = one(misread, big);
  assert.deepStrictEqual(got.verdict, { kind: 'broke', rules: ['finance-first'] });
  assert.strictEqual(
    verdictLine(misread, got).text,
    'Not as expected: ended at Paid, but broke “Over £1,000 is paid only after finance approves.”, and you expected every rule kept.',
  );
  assert.match(
    myraNote(misread, got) ?? '',
    /breaks “Over £1,000 is paid only after finance approves\.”, but I expect/,
  );
  assert.deepStrictEqual(one(misread, { ...big, keepsRules: false }).verdict, { kind: 'expected' }, 'unless not asked');
});

await c.check('an end the flow no longer has, and a case that reaches none, are not as expected', () => {
  const gone = one(pilots, own({ id: 'g', name: 'Gone', expect: { end: 'shelved', name: 'Shelved' } }));
  assert.deepStrictEqual(gone.verdict, { kind: 'gone' });
  assert.match(
    verdictLine(pilots, gone).text,
    /^Not as expected: this version has no end called Shelved, and the case /,
  );
  // the Decline at Triage that leads nowhere, as a build that dropped its wire writes it
  const nowhere: Flow = { ...pilots, moves: pilots.moves.filter(m => m.id !== 'triage-decline') };
  const stuck = one(
    nowhere,
    own({
      id: 's',
      name: 'Stuck',
      choices: { triage: ['Decline'] },
      expect: { end: 'declined', name: 'Idea declined' },
    }),
  );
  assert.deepStrictEqual(stuck.verdict, { kind: 'unended' });
  assert.strictEqual(
    verdictLine(nowhere, stuck).text,
    'Not as expected: stopped at Triage the idea before any end, you expected Idea declined.',
  );
});

await c.check('a case naming a step, field or choice the flow lost runs without it, says so and keeps it', () => {
  const k = own({
    id: 'lost',
    name: 'Sent back',
    values: { budget: 60000 },
    choices: { triage: ['Send back for detail', 'Pass on'], review: ['Yes'], assessment: ['Pass on'] },
    takes: { review: 3 },
    expect: { end: 'approved', name: 'Pilot approved' },
  });
  // the build drops Add the missing detail, and Triage's Send back with it
  const dropped: Flow = {
    ...pilots,
    steps: pilots.steps.filter(s => s.id !== 'detail'),
    moves: pilots.moves.filter(m => m.from !== 'detail' && m.to[0] !== 'detail'),
  };
  const got = one(dropped, k);
  assert.deepStrictEqual(got.lost, [
    { kind: 'field', field: 'budget' },
    { kind: 'choice', step: 'triage', choice: 'Send back for detail' },
    { kind: 'step', step: 'review' },
  ]);
  assert.strictEqual(
    lostLine(dropped, got.lost),
    'This version doesn’t have the field budget, the choice “Send back for detail” at Triage the idea and the step review, so the case runs without them. Your case keeps them.',
  );
  assert.deepStrictEqual(got.verdict, { kind: 'expected' }, 'it still runs, on what the flow has');
  assert.deepStrictEqual(got.own, k, 'the case itself is kept as written');
  assert.strictEqual(lostLine(pilots, one(pilots, own({ id: 'x' })).lost), undefined);
  const value = one(expense, own({ id: 'v', values: { receipt: 'maybe' } }));
  assert.strictEqual(lostLine(expense, value.lost)?.startsWith('This version doesn’t have “maybe” as Receipt,'), true);
});

await c.check('Simulate’s line says how many of the person’s cases are off, and nothing while none is', () => {
  assert.strictEqual(doubtLine(0, 3), undefined);
  assert.strictEqual(doubtLine(1, 1), 'Your own case doesn’t go as you expect, so the board may have been misread.');
  assert.strictEqual(
    doubtLine(1, 3),
    '1 of your 3 cases doesn’t go as you expect, so the board may have been misread.',
  );
  assert.strictEqual(doubtLine(2, 3), '2 of your 3 cases don’t go as you expect, so the board may have been misread.');
  for (const line of [doubtLine(1, 1), doubtLine(2, 3)])
    assert.ok(!/\b(will|chance|likely)\b/i.test(line ?? ''), 'no will, chance or likely');
});

c.done();
console.log('OWN CASE WORDS OK');
