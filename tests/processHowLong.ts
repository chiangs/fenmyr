// What a change build may do to the target and the actual, and what the builder and Myra are told of them: a time the build
// changed or dropped whose cards are as they were, and that the request doesn't speak of, goes back as it was; one whose card
// changed, one with no card and one the build added stay; the builder is told what each is, in clock hours and no step, and to
// add a control for the target; Myra sums them up before a first build, may ask once and never holds the build for them. In
// Node, with no app.
import assert from 'node:assert';
import { buildProcess } from '../src/host/processPrompt.ts';
import { ask } from '../src/host/prompts.ts';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { checks } from './support/checks.ts';
import { actual, type Raw, raw, target } from './support/howLong.ts';

const c = checks();

// the board a change build was sent: the notes a time came from
const note = (id: string, title: string) => ({ id, type: 'note' as const, title });
const CARDS: BoardBrief['cards'] = [
  note('offer', 'Send offer'),
  note('desk', 'Set up desk'),
  note('ready', 'Ready'),
  note('goal', 'Goal: one week'),
  note('today', 'Today it takes two to three weeks'),
];
const BOARD: BoardBrief = { v: 1, cards: CARDS };
const FLOW = raw({ target, actual });
const edited = (change: (f: Raw) => void, board: BoardBrief = BOARD, request = '') => {
  const flow = structuredClone(FLOW);
  change(flow);
  return unasked({ board: BOARD, flow: FLOW }, { board, flow }, request);
};
const reworded = (id: string): BoardBrief => ({
  v: 1,
  cards: CARDS.map(x => (x.id === id ? { ...x, title: `${x.title}, reworded` } : x)),
});

await c.check('a target the build changed, whose card did not, goes back unless the request speaks of it', () => {
  const r = edited(f => {
    f.target = { hours: 120, cards: ['goal'] };
  });
  assert.deepEqual(r.parts, [{ part: 'flow', id: 'target', kind: 'changed', words: 'the target of 7 days' }]);
  assert.deepEqual(r.flow, FLOW, 'the file is as it was');
  assert.equal(parseFlow(r.flow).kind, 'ok');
  const change = (f: Raw) => {
    f.target = { hours: 120, cards: ['goal'] };
  };
  assert.deepEqual(edited(change, reworded('goal')).parts, [], 'the card that said it changed');
  assert.deepEqual(edited(change, BOARD, 'The goal is now five days').parts, [], 'the request names it');
  assert.deepEqual(edited(change, BOARD, 'Add a reminder').parts.length, 1, 'a request that does not');
});

await c.check('an actual the build changed or dropped goes back the same way, and each is put back alone', () => {
  const r = edited(f => {
    delete f.actual;
    f.target = { hours: 96, cards: ['goal'] };
  });
  assert.deepEqual(
    r.parts.map(p => [p.id, p.kind, p.words]),
    [
      ['target', 'changed', 'the target of 7 days'],
      ['actual', 'removed', 'the time it takes today, 14 to 21 days'],
    ],
  );
  assert.deepEqual(r.flow, FLOW);
  const only = edited(f => {
    f.actual = { from: 100, to: 120, cards: ['today'] };
  }, reworded('goal'));
  assert.deepEqual(
    only.parts.map(p => p.id),
    ['actual'],
    'only the one whose card is as it was',
  );
  assert.deepEqual(only.flow, FLOW);
  const named = edited(
    f => {
      f.actual = { from: 100, to: 120, cards: ['today'] };
    },
    BOARD,
    'It takes less time today',
  );
  assert.deepEqual(named.parts, []);
});

await c.check('a time with no card, or one the build added, is its own and stays', () => {
  const nameless = { ...FLOW, target: { hours: 168 }, actual: { from: 336, to: 504 } };
  const flow = { ...nameless, target: { hours: 120 } };
  assert.deepEqual(unasked({ board: BOARD, flow: nameless }, { board: BOARD, flow }).parts, []);
  const none = raw();
  assert.deepEqual(unasked({ board: BOARD, flow: none }, { board: BOARD, flow: { ...none, target } }).parts, []);
});

// what the builder and Myra are told
const prompt = buildProcess({
  request: 'Build it.',
  purpose: '',
  cards: '[]',
  errors: '',
  design: '',
  myra: '',
  boardDesign: '',
  boardRules: '',
  ignoreRepo: { rules: false, design: false },
  pictures: '',
});

await c.check(
  'the builder is told what is the target and the actual, in clock hours, and that they are no step',
  () => {
    for (const says of [
      'is the process\'s own "target" or "actual", not a step',
      '("within a week", "goal: 7 days", "SLA 5 working days")',
      '"target": {"hours": 168, "cards": [the card\'s id]}',
      '("takes two to three weeks today", "average 12 days")',
      '"actual": {"from": 336, "to": 504, "cards": [the card\'s id]}',
      'write it as "from" alone',
      'the clock runs through weekends except where a step has "days", so 5 working days is 7 days, which is 168 hours',
      'A time said of one step is that step\'s "takes" and goes in neither',
      'A card that only says one of these is no step and no end',
      'Never invent either',
      'take the one that says it plainest, and say in your reply which card you took',
      'A card that only says how long the whole process takes is neither',
    ])
      assert.ok(prompt.includes(says), `the builder is told: ${says}`);
    assert.ok(prompt.includes('The "target" and the "actual" are parts here'), 'a change build keeps them');
  },
);

await c.check('a flow with a target gets a control for it, which no request had to name', () => {
  assert.ok(
    prompt.includes(
      'When src/flow.json has a "target", add one control for it, even though the request doesn\'t name it',
    ),
  );
  assert.ok(prompt.includes('"flow.target.hours": {"kind": "number", "label": "Target time", "value": 168'));
  assert.ok(prompt.includes('Unlike the other keys it has no part id after "flow."'));
  assert.ok(prompt.includes('Keep every control already there, with its key'));
});

const base = {
  request: 'what do you read here?',
  boardJSON: '{"prototype":{"stack":"react","kind":"process"}}',
  style: { name: 'Myra', chat: 'normal' as const, emoji: true },
  commands: undefined,
  confirmed: false,
  mobbin: false,
  higgs: false,
  web: false,
  vaultNotes: [],
  vaultTasks: undefined,
  canVault: false,
  files: [],
  plan: undefined,
  prototype: true,
  process: true,
};

await c.check(
  'Myra sums up the target and today’s time before a first build, may ask once, and never blocks on them',
  () => {
    const on = ask(base);
    const from = on.indexOf('PROCESS BOARD:');
    const reading = on.slice(from, on.indexOf('\nGIT ON PROTOTYPES:', from));
    for (const says of [
      'A time said of the whole process in any card is neither a step nor an end',
      'how long it should take is the target and how long it takes today is the actual',
      'In that sum-up say each when the cards give it',
      'when the cards give neither you may ask once how long it should take and how long it takes today',
      'Never hold the build for either',
      'and the target and the actual when the cards give them',
    ])
      assert.ok(reading.includes(says), `Myra is told: ${says}`);
    assert.ok(
      !ask({ ...base, process: false }).includes('how long it should take is the target'),
      'a screens board is not',
    );
  },
);

c.done();
