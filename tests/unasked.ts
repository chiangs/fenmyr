// What a change build changed that no changed card asked for, worked out from the board each build was sent and the files
// it was given and wrote (src/kit/process/engine/unasked.ts). A part of the flow that changed or went, whose cards are
// all as they were, goes back as it was; a part whose card changed, a part with no cards, an added part and a part that
// is the request's own stay. A case or a control that went always comes back, and so does the order of a step's moves
// when none of their cards changed. A result that wouldn't read puts back nothing. A plain Node test: nothing is run.
import assert from 'node:assert';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { type Side, unasked } from '../src/kit/process/engine/unasked.ts';
import { checks } from './support/checks.ts';

const CARDS: BoardBrief['cards'] = [
  { id: 'submit', type: 'note', title: 'Submit the expense' },
  { id: 'approve', type: 'note', title: 'Manager approves', wires: [{ to: 'paid', arrow: 'end', label: 'Approve' }] },
  { id: 'paid', type: 'note', title: 'Paid' },
  { id: 'rejected', type: 'note', title: 'Rejected' },
];
const BOARD: BoardBrief = { v: 1, cards: CARDS };

const kase = (id: string, name: string, amount: number, choices: Record<string, string[]>) => ({
  id,
  name,
  values: { amount },
  choices,
  cards: ['submit'],
});

// the flow as a builder writes it: shorthand and all, which the check must give back as it was written
const FLOW = {
  v: 1,
  name: 'Expenses',
  people: [
    { id: 'emp', name: 'Employee', cards: ['submit'] },
    { id: 'mgr', name: 'Manager', cards: ['approve'] },
  ],
  fields: [{ id: 'amount', label: 'Amount', type: 'money', cards: ['submit'] }],
  steps: [
    { id: 'submit', name: 'Submit', by: 'emp', takes: 1, cards: ['submit'] },
    { id: 'approve', name: 'Approve', by: 'mgr', takes: 24, cards: ['approve'] },
  ],
  ends: [
    { id: 'paid', name: 'Paid', cards: ['paid'] },
    { id: 'rejected', name: 'Rejected', cards: ['rejected'] },
  ],
  moves: [
    { id: 'm-submit', from: 'submit', to: 'approve', cards: ['submit', 'approve'] },
    { id: 'm-yes', from: 'approve', to: 'paid', choice: 'Approve', cards: ['approve', 'paid'] },
    { id: 'm-no', from: 'approve', to: 'rejected', choice: 'Reject', cards: ['approve', 'rejected'] },
  ],
  messages: [
    {
      id: 'msg-new',
      to: 'mgr',
      via: 'email',
      on: { enter: 'approve' },
      subject: 'New expense to approve',
      text: 'Please approve {amount}.',
      cards: ['submit'],
    },
    {
      id: 'msg-paid',
      to: 'emp',
      via: 'email',
      on: { end: 'paid' },
      subject: 'Paid',
      text: 'You were paid.',
      cards: ['paid'],
    },
  ],
  rules: [{ id: 'cap', text: 'Nothing over £1,000', must: { field: 'amount', op: '<', value: 1000 }, cards: [] }],
  cases: [
    kase('lunch', 'Team lunch', 50, { approve: ['Approve'] }),
    kase('big', 'Big spend', 5000, { approve: ['Reject'] }),
  ],
};
const TWEAKS = {
  'flow.steps.approve.takes': { kind: 'number', label: 'Approve takes', value: 24 },
  cases: { kind: 'custom', label: 'Cases', value: null },
  'flow.steps.submit.takes': { kind: 'number', label: 'Submit takes', value: 1 },
};

type Flow = typeof FLOW;
const copy = <T>(x: T): T => structuredClone(x);
const before: Side = { board: BOARD, flow: FLOW, tweaks: TWEAKS };
// the build's files: the flow as `change` leaves it, over a copy, and the board it was sent
const built = (change: (f: Flow) => void, board: BoardBrief = BOARD, tweaks: unknown = TWEAKS): Side => {
  const flow = copy(FLOW);
  change(flow);
  return { board, flow, tweaks };
};
const reads = (x: unknown) => assert.strictEqual(parseFlow(x).kind, 'ok', 'the file reads');
const words = (r: ReturnType<typeof unasked>) => r.parts.map(p => p.words);
const reworded = (cards: string[]): BoardBrief => ({
  v: 1,
  cards: CARDS.map(c => (cards.includes(c.id) ? { ...c, title: `${String(c.title)}, reworded` } : c)),
});

const c = checks();

await c.check(
  'a message the build reworded, whose card did not change, goes back as the builder had written it',
  () => {
    const r = unasked(
      before,
      built(f => {
        const m = f.messages[0];
        if (m) m.subject = 'Please look at this expense';
      }),
    );
    assert.deepStrictEqual(words(r), ['the message New expense to approve']);
    assert.deepStrictEqual(r.parts[0], {
      part: 'messages',
      id: 'msg-new',
      kind: 'changed',
      words: 'the message New expense to approve',
    });
    assert.deepStrictEqual(r.flow, FLOW, 'the whole file is as it was, in the builder’s own shape');
    reads(r.flow);
    assert.strictEqual(r.tweaks, undefined, 'and the controls, which hold, are not given');
    assert.strictEqual(r.unread, false);
  },
);

await c.check('a part the request names is kept though no card of it changed, by either version’s name', () => {
  const reword = (f: Flow) => {
    const m = f.messages[0];
    if (m) m.subject = 'Please look at this expense';
  };
  assert.deepStrictEqual(unasked(before, built(reword), 'Make the new expense to approve email friendlier').parts, []);
  assert.deepStrictEqual(unasked(before, built(reword), 'Use “Please look at this expense” as the subject').parts, []);
  assert.deepStrictEqual(words(unasked(before, built(reword), 'Add a reminder')), [
    'the message New expense to approve',
  ]);
  const swap = (f: Flow) => {
    f.moves = [f.moves[0], f.moves[2], f.moves[1]].flatMap(m => (m ? [m] : []));
  };
  assert.deepStrictEqual(unasked(before, built(swap), 'Try the paths out of approve the other way round').parts, []);
  const drop = (f: Flow) => {
    f.cases = f.cases.slice(1);
  };
  assert.strictEqual(
    unasked(before, built(drop), `Remove ${String(FLOW.cases?.[0]?.name)}`).parts.length,
    1,
    'a case still comes back',
  );
});

await c.check('a message whose card changed stays as it was reworded', () => {
  const r = unasked(
    before,
    built(
      f => {
        const m = f.messages[0];
        if (m) m.subject = 'Please look at this expense';
      },
      reworded(['submit']),
    ),
  );
  assert.deepStrictEqual(r.parts, []);
  assert.strictEqual(r.flow, undefined, 'nothing to put back, so no file');
});

await c.check('a card taken off the board, or added to it, counts as changed', () => {
  const gone: BoardBrief = { v: 1, cards: CARDS.filter(x => x.id !== 'submit') };
  const reword = (f: Flow) => {
    const m = f.messages[0];
    if (m) m.subject = 'Please look at this expense';
  };
  assert.deepStrictEqual(unasked(before, built(reword, gone)).parts, [], 'a card taken off');
  // the message names a card that is new: it wasn't there before, so it asked
  const named = built(f => {
    reword(f);
    const m = f.messages[0];
    if (m) m.cards = ['fresh'];
  });
  assert.deepStrictEqual(
    unasked(before, { ...named, board: { v: 1, cards: [...CARDS, { id: 'fresh', type: 'note', title: 'New' }] } })
      .parts,
    [],
    'a card added',
  );
});

await c.check('a card whose wires changed counts as changed, so its move may change', () => {
  const rewired: BoardBrief = {
    v: 1,
    cards: CARDS.map(x => (x.id === 'approve' ? { ...x, wires: [{ to: 'rejected', arrow: 'end' as const }] } : x)),
  };
  const moveChanged = (f: Flow) => {
    const m = f.moves[1];
    if (m) m.to = 'rejected';
  };
  assert.deepStrictEqual(unasked(before, built(moveChanged, rewired)).parts, []);
  assert.deepStrictEqual(words(unasked(before, built(moveChanged))), ['the move from Approve to Paid']);
});

await c.check('a case the build dropped comes back in its place, whatever asked', () => {
  const r = unasked(
    before,
    built(
      f => {
        f.cases = f.cases.filter(x => x.id !== 'lunch');
      },
      reworded(['submit']),
    ),
  );
  assert.deepStrictEqual(words(r), ['the case Team lunch'], 'though its card changed');
  assert.deepStrictEqual(r.flow, FLOW, 'back first, where it was');
});

await c.check('a step the request asked for, with no cards, is kept, and so is a change to a part with none', () => {
  const r = unasked(
    before,
    built(f => {
      f.steps.push({ id: 'review', name: 'Review', by: 'mgr', takes: 2, cards: [] });
      f.moves.push({ id: 'm-review', from: 'review', to: 'paid', choice: '', cards: [] });
      const rule = f.rules[0];
      if (rule) rule.text = 'Nothing over £2,000';
    }),
  );
  assert.deepStrictEqual(r.parts, [], 'an added step and move, and a rule from the rules');
  assert.strictEqual(r.flow, undefined);
});

await c.check(
  'a step whose card did not change and was reworded goes back, with the move out of a removed part',
  () => {
    const r = unasked(
      before,
      built(f => {
        f.steps = f.steps.filter(s => s.id !== 'approve');
        f.moves = f.moves.filter(m => m.from !== 'approve' && m.to !== 'approve');
        f.people = f.people.filter(p => p.id !== 'mgr');
        f.messages = f.messages.filter(m => m.id !== 'msg-new');
        f.cases = f.cases.map(x => ({ ...x, choices: {} }));
      }),
    );
    assert.deepStrictEqual(
      words(r).toSorted(),
      [
        'the case Big spend',
        'the case Team lunch',
        'the message New expense to approve',
        'the move from Approve to Paid',
        'the move from Approve to Rejected',
        'the move from Submit to Approve',
        'the person Manager',
        'the step Approve',
      ].toSorted(),
    );
    assert.deepStrictEqual(r.flow, FLOW, 'everything is back where it stood');
  },
);

await c.check('the moves out of a step that were reordered go back when none of their cards changed', () => {
  const swap = (f: Flow) => {
    f.moves = [f.moves[0], f.moves[2], f.moves[1]].flatMap(m => (m ? [m] : []));
  };
  const r = unasked(before, built(swap));
  assert.deepStrictEqual(words(r), ['the order of the moves from Approve']);
  assert.deepStrictEqual(r.flow, FLOW);
  const kept = unasked(before, built(swap, reworded(['approve'])));
  assert.deepStrictEqual(kept.parts, [], 'a card of theirs changed, so the order was asked for');
});

await c.check('a reorder that is only a part added among them is no order', () => {
  const r = unasked(
    before,
    built(f => {
      f.moves.splice(2, 0, { id: 'm-maybe', from: 'approve', to: 'paid', choice: 'Maybe', cards: [] });
    }),
  );
  assert.deepStrictEqual(r.parts, []);
});

await c.check('a control the build dropped comes back among the others, in its place', () => {
  const { 'flow.steps.approve.takes': _taken, ...dropped } = TWEAKS;
  const r = unasked(
    before,
    built(() => undefined, BOARD, dropped),
  );
  assert.deepStrictEqual(r.parts, [
    { part: 'controls', id: 'flow.steps.approve.takes', kind: 'removed', words: 'the control Approve takes' },
  ]);
  assert.deepStrictEqual(Object.keys(r.tweaks ?? {}), Object.keys(TWEAKS), 'in the order it was');
  assert.deepStrictEqual(r.tweaks, TWEAKS);
  assert.strictEqual(r.flow, undefined, 'the flow is not given: nothing in it went back');
  const none = unasked(
    before,
    built(() => undefined, BOARD, null),
  );
  assert.strictEqual(none.parts.length, 3, 'a file that is not controls drops them all');
  assert.deepStrictEqual(none.tweaks, TWEAKS);
});

await c.check('a case the person kept in the preview comes back when the build drops it from the list', () => {
  const mine = { id: 'mine', name: 'My own', values: {}, choices: {}, takes: {}, cards: [] };
  const other = { id: 'other', name: 'Another', values: {}, choices: {}, takes: {}, cards: [] };
  const had = { ...TWEAKS, cases: { kind: 'custom', label: 'Cases', value: [mine, other] } };
  const left = { ...TWEAKS, cases: { kind: 'custom', label: 'Cases', value: [other] } };
  const r = unasked(
    { ...before, tweaks: had },
    built(() => undefined, BOARD, left),
  );
  assert.deepStrictEqual(words(r), ['the case My own']);
  assert.deepStrictEqual(r.tweaks, had, 'back first, as it was');
  const wiped = { ...TWEAKS, cases: { kind: 'custom', label: 'Cases', value: null } };
  assert.deepStrictEqual(
    words(
      unasked(
        { ...before, tweaks: had },
        built(() => undefined, BOARD, wiped),
      ),
    ),
    ['the case My own', 'the case Another'],
  );
});

await c.check('nothing is put back when the file with the parts put back would not read', () => {
  // the Manager's card was taken off the board, and the build, which may remove its person, also moved the step Approve
  // (whose card did not change) to the Employee. Putting that step back needs the Manager, whom nothing puts back.
  const board: BoardBrief = { v: 1, cards: CARDS };
  const was: Side = {
    board: { v: 1, cards: [...CARDS, { id: 'boss', type: 'note', title: 'Boss' }] },
    flow: {
      ...FLOW,
      people: FLOW.people.map(p => (p.id === 'mgr' ? { ...p, cards: ['boss'] } : p)),
    },
    tweaks: TWEAKS,
  };
  const now = built(f => {
    f.people = f.people.filter(p => p.id !== 'mgr');
    f.steps = f.steps.map(s => (s.id === 'approve' ? { ...s, by: 'emp' } : s));
    f.messages = f.messages.map(m => (m.to === 'mgr' ? { ...m, to: 'emp' } : m));
  }, board);
  reads(now.flow);
  const r = unasked(was, now);
  assert(r.parts.length > 0, 'they were found');
  assert.strictEqual(r.unread, true, 'and said not put back');
  assert.strictEqual(r.flow, undefined);
  assert.strictEqual(r.tweaks, undefined, 'and the controls stay as they are too');
});

await c.check('a file it can’t read, or one that has nothing to compare with, puts nothing back', () => {
  const now = built(f => {
    const m = f.messages[0];
    if (m) m.subject = 'Reworded';
  });
  assert.deepStrictEqual(unasked({ ...before, flow: undefined }, now).parts, [], 'no flow before it');
  assert.deepStrictEqual(unasked(before, { ...now, flow: '{' }).parts, [], 'a flow that is not JSON');
  assert.deepStrictEqual(unasked(before, { ...now, flow: { v: 1 } }).parts, [], 'a flow with a mistake in it');
});

await c.check('what it is given is never changed', () => {
  const was = JSON.stringify(before),
    now = built(f => {
      f.cases = [];
    });
  const kept = JSON.stringify(now);
  unasked(before, now);
  assert.strictEqual(JSON.stringify(before), was);
  assert.strictEqual(JSON.stringify(now), kept);
});

c.done();
console.log('UNASKED OK');
