// A step started sooner and a path turned off, put on the board, with no app. What the panel sends Myra says what to draw:
// the wires to add and take off, each part named as the process names it with the id of its card, and what then waits for
// what; a path turned off takes its wire off and its card only when nothing else reaches it. The question she is asked says
// how a wire is drawn and taken off only when some change is one. The cards a change came from are those of the flow it was
// made to, and a build that leaves out the wait (`join`) of what a step leads to has not made the change. On the onboarding
// flow with the cards its parts would come from, and small flows for wires with words and a dashed one.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { applyTries, type Try } from '../src/kit/process/engine/tries.ts';
import { triesMade } from '../src/kit/process/engine/triesMade.ts';
import { boardTries } from '../src/kit/process/views/tryBoard.ts';
import { drawn } from '../src/kit/process/views/tryDraw.ts';
import { runAll, type Tried, tryOut } from '../src/kit/process/views/tryRun.ts';
import { readTriedChanges, type TriedChange, triedQuestion } from '../src/shared/triedChanges.ts';
import { checks } from './support/checks.ts';
import { flowCards } from './support/flowCards.ts';
import { readFlow } from './support/readFlow.ts';
import { move, step, tiny } from './support/tinyFlow.ts';

// each part has the ids of the cards it comes from: a step or an end its own, a move the two its wire joins
const onboarding = readFlow(flowCards('onboarding').flow);

const SOONER: Try = { kind: 'sooner', step: 'hardware', after: 'request' };
const OFF: Try = { kind: 'off', move: 'account-details' };
const tried = (...tries: Try[]): Tried[] => tries.map((t, key) => ({ key, try: t, withRule: false }));
const sent = (flow: Flow, ...tries: Try[]) => boardTries(tryOut(runAll(flow), tried(...tries)));
const asked = (list: ReturnType<typeof sent>) => triedQuestion(list.map((t): TriedChange => ({ ...t }))).sent;

const c = checks();

await c.check('a step started sooner says the wire to draw, the one to take off and what then waits', () => {
  assert.equal(
    drawn(onboarding, SOONER),
    'Draw it: a Flow wire from Request onboarding (card request) to Order hardware (card hardware); take off the wire from Training on portal B (card portal-b) to Order hardware (card hardware) and draw a Flow wire from Training on portal B (card portal-b) to Switch on access (card access) in its place; Switch on access then waits for Order hardware and Training on portal B.',
  );
});

await c.check('a wire that stands in for another keeps its words and its dash', () => {
  const words = tiny({
    steps: [step('a', 1), step('b', 1), step('c', 1), step('d', 1)],
    ends: [{ id: 'end', name: 'End' }],
    moves: [
      move('a', 'b', { choice: 'Go', label: 'Go ahead' }),
      move('a', 'end', { choice: 'Stop' }),
      move('b', 'c'),
      move('c', 'd'),
      move('d', 'end'),
    ],
  });
  assert.equal(
    drawn(words, { kind: 'sooner', step: 'c', after: 'a' }),
    'Draw it: a Flow wire from a to c with the words “Go ahead”; take off the wire from b to c and draw a Flow wire from b to d in its place; d then waits for c and b.',
  );
  const dashed = tiny({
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
  assert.equal(
    drawn(dashed, { kind: 'sooner', step: 'd', after: 'a' }),
    'Draw it: a Flow wire from a to d; take off the wire from b to d and draw a Flow wire from b to End with the words “Fast track” as a dashed wire in its place; take off the wire from c to d and draw a Flow wire from c to End in its place.',
  );
});

await c.check('a path turned off takes its wire off, and its card only when nothing else reaches it', () => {
  assert.equal(
    drawn(onboarding, OFF),
    'Draw it: take off the wire from Create account (card account) to Answer missing details (card details); nothing else reaches Answer missing details (card details), so take that card off too (removing a card waits for their yes).',
  );
  assert.equal(
    drawn(onboarding, { kind: 'off', move: 'details-account' }),
    'Draw it: take off the wire from Answer missing details (card details) to Create account (card account).',
    'Create account is reached by the request as well',
  );
  assert.equal(drawn(onboarding, { kind: 'off', move: 'nowhere' }), '');
});

await c.check(
  'the other changes are words on cards and wires, so say nothing to draw, nor does one that can’t be made',
  () => {
    const others: Try[] = [
      { kind: 'number', part: 'steps', id: 'hardware', field: 'takes', value: 4 },
      { kind: 'skip', step: 'link', as: 'Passed' },
      { kind: 'give', step: 'hardware', person: 'it' },
      { kind: 'tell', message: 'm', person: 'it' },
      { kind: 'grant', person: 'it', authority: 'Order' },
      { kind: 'sooner', step: 'request', after: 'hardware' },
    ];
    for (const t of others) assert.equal(drawn(onboarding, t), '', JSON.stringify(t));
  },
);

await c.check('what Fenmyr is sent carries it with the cards, for the way on of the step too', () => {
  const [one, two] = sent(onboarding, SOONER, OFF);
  assert.ok(one?.draw?.startsWith('Draw it: a Flow wire from Request onboarding'));
  assert.deepEqual(
    one?.cards,
    ['request', 'hardware', 'portal-b', 'account', 'access'],
    'the step, what it follows, leads to',
  );
  assert.deepEqual(two?.cards, ['account', 'details']);
  assert.ok(two?.draw?.includes('take that card off too'));
  const [number] = sent(onboarding, { kind: 'number', part: 'steps', id: 'hardware', field: 'takes', value: 4 });
  assert.ok(number && !('draw' in number), 'a number has no draw');
  assert.deepEqual(sent(onboarding), []);
});

await c.check('a change tried after another is drawn on the flow the one before it made', () => {
  const first: Try = { kind: 'sooner', step: 'hardware', after: 'request' };
  // the path from Training on portal B to Switch on access is the one the first change drew, in place of the one to Hardware
  const both = sent(onboarding, first, { kind: 'off', move: 'portal-b-hardware' });
  assert.equal(
    both[1]?.draw,
    'Draw it: take off the wire from Training on portal B (card portal-b) to Switch on access (card access).',
    'Switch on access is reached by Order hardware as well, so its card stays',
  );
});

await c.check('the question says how a wire is drawn and taken off only when a change is one', () => {
  const wires = asked(sent(onboarding, SOONER, OFF));
  assert.ok(
    wires.includes(
      '1. Start Order hardware right after Request onboarding (Started after Training on portal B). From the cards: request, hardware, portal-b, account, access. Draw it: a Flow wire from',
    ),
  );
  assert.ok(
    wires.includes(
      '\n2. No path from Create account to Answer missing details (Was taken on Details missing). From the cards: account, details. Draw it: take off',
    ),
  );
  assert.match(
    wires,
    /"connect": \[\{"a": "card id", "b": "card id", "kind": "flow"\}\] and taken off with "disconnect": \[\["card id it starts at", "card id it ends at"\]\], which leaves both cards/,
  );
  assert.match(wires, /in the order they were tried.*leave alone a wire already as it should be/);
  const number = asked(sent(onboarding, { kind: 'number', part: 'steps', id: 'hardware', field: 'takes', value: 4 }));
  assert.ok(!number.includes('disconnect') && !number.includes('Draw it'), 'a number is asked as it was');
});

await c.check('the preview’s list is read with what to draw, and a draw that is not words is left out', () => {
  const [one] = sent(onboarding, SOONER);
  const got = readTriedChanges(JSON.parse(JSON.stringify([one])));
  assert.deepEqual(got, { kind: 'ok', tries: [one] });
  const odd = { ...one, draw: 7 };
  const read = readTriedChanges([odd]);
  assert.ok(read.kind === 'ok' && !('draw' in (read.tries[0] ?? {})), 'a draw that is not words is dropped');
});

await c.check('a build that leaves what the step leads to unheld has not made the change', () => {
  const want = applyTries(onboarding, [SOONER]).flow;
  const verdict = (after: Flow) => triesMade(onboarding, [SOONER], after);
  assert.deepEqual(verdict(want), { made: [SOONER], missed: [] });
  const unheld: Flow = { ...want, steps: want.steps.map(s => (s.id === 'access' ? { ...s, join: false } : s)) };
  assert.deepEqual(
    verdict(unheld),
    { made: [], missed: [SOONER] },
    'Switch on access would start for each that reaches it',
  );
  assert.deepEqual(verdict(onboarding).missed, [SOONER], 'and the flow as it was has not');
});

await c.check('a path turned off is made when it is gone, and missed when it is still there', () => {
  const want = applyTries(onboarding, [OFF]).flow;
  assert.deepEqual(triesMade(onboarding, [OFF], want), { made: [OFF], missed: [] });
  assert.deepEqual(triesMade(onboarding, [OFF], onboarding), { made: [], missed: [OFF] });
});

c.done();
console.log('FLOW SOONER BOARD OK');
