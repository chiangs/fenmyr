// A path a build took off is not an unasked change in the cases that made its choice, with no app. Turning a path off takes
// its choice out of every case, so a case that lists no card of the path's steps changes with no card of its own, and put
// back it would hold a choice no move offers, which doesn't read and would keep everything else from going back too. Such a
// case stays as the build left it; a case that lost a choice something else still offers is still the build's to answer for.
// A plain Node test: nothing is run.
import assert from 'node:assert';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { checks } from './support/checks.ts';

const wire = (to: string, label?: string) => ({ to, arrow: 'end' as const, ...(label ? { label } : {}) });
const board = (offered: boolean): BoardBrief => ({
  v: 1,
  cards: [
    { id: 'request', type: 'note', title: 'Request', wires: [wire('account')] },
    {
      id: 'account',
      type: 'note',
      title: 'Create account',
      wires: [...(offered ? [wire('details', 'Details missing')] : []), wire('ready', 'Created')],
    },
    ...(offered ? [{ id: 'details', type: 'note', title: 'Answer missing details', wires: [wire('account')] }] : []),
    { id: 'ready', type: 'note', title: 'Ready' },
  ],
});

const kase = (id: string, choices: Record<string, string[]>, cards: string[], more: object = {}) => ({
  id,
  name: id,
  values: {},
  choices,
  cards,
  ...more,
});
const BOTH = { account: ['Details missing', 'Created'] };
const LEFT = { account: ['Created'] };
const flow = (offered: boolean, cases: object[]) => ({
  v: 1,
  name: 'Onboarding',
  people: [{ id: 'it', name: 'IT', role: 'Desk', cards: [] }],
  fields: [],
  steps: [
    { id: 'request', name: 'Request', by: 'it', takes: 1, cards: ['request'] },
    { id: 'account', name: 'Create account', by: 'it', takes: 8, cards: ['account'] },
    ...(offered ? [{ id: 'details', name: 'Answer missing details', by: 'it', takes: 8, cards: ['details'] }] : []),
  ],
  ends: [{ id: 'ready', name: 'Ready', cards: ['ready'] }],
  moves: [
    { id: 'm1', from: 'request', to: 'account', cards: ['request', 'account'] },
    ...(offered
      ? [
          { id: 'm2', from: 'account', to: 'details', choice: 'Details missing', cards: ['account', 'details'] },
          { id: 'm3', from: 'details', to: 'account', cards: ['details', 'account'] },
        ]
      : []),
    { id: 'm4', from: 'account', to: 'ready', choice: 'Created', cards: ['account', 'ready'] },
  ],
  cases,
});

// "stale" lists the cards of the steps it passes, "early" only the first, and both chose Details missing
const STALE = ['request', 'account', 'details'];
const was = (cases: object[]) => ({ board: board(true), flow: flow(true, cases) });
const built = (cases: object[]) => ({ board: board(false), flow: flow(false, cases) });
const ASK = 'Turn off the path from Create account to Answer missing details';
const reads = (x: unknown) => assert.strictEqual(parseFlow(x).kind, 'ok', 'the file reads');

const c = checks();

await c.check('a case that lists no card of the path loses its choice with it, and nothing is put back', () => {
  const before = was([kase('stale', BOTH, STALE), kase('early', BOTH, ['request'])]);
  const after = built([kase('stale', LEFT, ['request', 'account']), kase('early', LEFT, ['request'])]);
  reads(before.flow);
  reads(after.flow);
  const r = unasked(before, after, ASK);
  assert.deepStrictEqual(r.parts, [], 'the cases are the path’s, not unasked');
  assert.strictEqual(r.unread, false);
  assert.strictEqual(r.flow, undefined, 'and no file is given back');
});

await c.check(
  'the same without the request naming it: the card of the path changed, the case’s did not need to',
  () => {
    const r = unasked(was([kase('early', BOTH, ['request'])]), built([kase('early', LEFT, ['request'])]));
    assert.deepStrictEqual(r.parts, []);
    assert.strictEqual(r.unread, false);
  },
);

await c.check('a case that lost a choice no path took off is still put back', () => {
  const lost = unasked(
    was([kase('early', { account: ['Created'] }, ['request'])]),
    built([kase('early', {}, ['request'])]),
  );
  assert.deepStrictEqual(
    lost.parts.map(p => p.id),
    ['early'],
    'Created is still offered, so its loss is the build’s',
  );
  reads(lost.flow);
});

await c.check(
  'a path the build took off with no card asking goes back, and the cases that made its choice with it',
  () => {
    const before = was([kase('early', BOTH, ['request'])]);
    // the board still has the card and the wire, so nothing on it asked for the path to go
    const after = { board: board(true), flow: flow(false, [kase('early', LEFT, ['request'])]) };
    const r = unasked(before, after, 'Make the welcome email friendlier');
    assert.deepStrictEqual(
      r.parts.map(p => p.words).toSorted(),
      [
        'the case early',
        'the move from Answer missing details to Create account',
        'the move from Create account to Answer missing details',
        'the step Answer missing details',
      ].toSorted(),
    );
    assert.strictEqual(r.unread, false);
    assert.deepStrictEqual(r.flow, before.flow, 'everything is back where it stood');
  },
);

c.done();
console.log('UNASKED OFF OK');
