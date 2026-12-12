// A dashed wire is an optional path, and a flow says so: a move with `optional: true`, which parseFlow refuses without a choice,
// with an if, twice with one choice from a step, and on a step with no move that isn't optional. A case that picks it takes it
// and one that doesn't goes the other way, Carry on finishes a step without taking one, the spec, the Cases and compare views
// and the case editor say a path is optional, and the check after a build finds each dashed wire a build read as a path every
// case takes. In Node, with no app.
import assert from 'node:assert';
import { readBoardBrief } from '../src/kit/process/engine/board.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type Parsed, parseFlow } from '../src/kit/process/engine/parse.ts';
import { act, CARRY_ON, runCase, start } from '../src/kit/process/engine/run.ts';
import { specOf } from '../src/kit/process/engine/spec.ts';
import { misreadWires } from '../src/kit/process/engine/wireReading.ts';
import { choiceLabel } from '../src/kit/process/views/caseEdits.ts';
import { moveWords } from '../src/kit/process/views/caseWords.ts';
import { changeLines } from '../src/kit/process/views/compareWords.ts';
import { roleRows } from '../src/kit/process/views/roleWords.ts';
import { replay } from '../src/kit/process/views/walkSides.ts';
import { runningOf } from '../src/kit/process/views/walkWords.ts';
import { checks } from './support/checks.ts';

const c = checks();

type Raw = Record<string, unknown>;
const doc = (moves: Raw[], more: Raw = {}) => ({
  v: 1,
  name: 'Document',
  people: [{ id: 'p', name: 'Priya' }],
  steps: [
    { id: 'draft', name: 'Draft', by: 'p', takes: 1 },
    { id: 'legal', name: 'Legal review', by: 'p', takes: 1 },
    { id: 'publish', name: 'Publish', by: 'p', takes: 1 },
  ],
  ends: [{ id: 'done', name: 'Published' }],
  moves,
  cases: [
    { id: 'checked', name: 'Checked', choices: { draft: 'Legal review' } },
    { id: 'straight', name: 'Straight' },
  ],
  ...more,
});
// Draft goes to Legal review only by choice, and to Publish otherwise; Legal review goes on to Publish, which ends
const dashed: Raw = {
  id: 'w1',
  from: 'draft',
  to: 'legal',
  choice: 'Legal review',
  optional: true,
  cards: ['draft', 'legal'],
};
const plain: Raw = { id: 'w2', from: 'draft', to: 'publish', cards: ['draft', 'publish'] };
const rest: Raw[] = [
  { id: 'w3', from: 'legal', to: 'publish', cards: ['legal', 'publish'] },
  { id: 'w4', from: 'publish', to: 'done', cards: ['publish'] },
];
const read = (p: Parsed): Flow => {
  if (p.kind !== 'ok') assert.fail(p.kind === 'bad' ? p.errors.join('\n') : 'the flow is blank');
  return p.flow;
};
const flowOf = (moves: Raw[], more: Raw = {}) => read(parseFlow(doc(moves, more)));
const optionalFlow = flowOf([dashed, plain, ...rest]);
const errorsOf = (raw: unknown) => {
  const p = parseFlow(raw);
  assert.equal(p.kind, 'bad', 'it is refused');
  return p.kind === 'bad' ? p.errors : [];
};
const pathOf = (flow: Flow, id: string) => {
  const kase = flow.cases.find(k => k.id === id);
  assert(kase, id);
  return runCase(flow, kase).path.join(' → ');
};

await c.check('an optional move reads, and a flow without the mark reads as it did', () => {
  assert.equal(optionalFlow.moves[0]?.optional, true);
  assert.equal(optionalFlow.moves[1]?.optional, undefined, 'the others carry no mark');
  const old = flowOf([{ ...dashed, optional: undefined, choice: 'Skip' }, plain, ...rest], {
    cases: [{ id: 'k', name: 'K', choices: { draft: 'Skip' } }],
  });
  assert.equal(old.moves[0]?.optional, undefined, 'a path marked only by its choice stays as it was');
  assert.equal(pathOf(old, 'k'), 'draft → legal → publish', 'and runs by its choice as before');
});

await c.check('each way an optional move can be wrong is refused, and said so the builder can act on it', () => {
  const refuses = (moves: Raw[], error: string) => {
    const errors = errorsOf(doc(moves));
    assert.ok(errors.includes(error), `"${error}" is among:\n  ${errors.join('\n  ')}`);
  };
  refuses([{ ...dashed, optional: 'yes' }, plain, ...rest], 'moves.w1: optional must be true, or left out');
  refuses([{ ...dashed, optional: false }, plain, ...rest], 'moves.w1: optional must be true, or left out');
  const { choice: _, ...noChoice } = dashed;
  refuses(
    [noChoice, plain, ...rest],
    'moves.w1: an optional move needs a "choice": the wire\'s words, or the name of the step or end it leads to',
  );
  refuses(
    [{ ...dashed, if: { field: 'amount', op: 'set' } }, plain, ...rest],
    'moves.w1: an optional move can\'t have an "if": only a case that picks its choice takes it, so take the "if" off',
  );
  refuses(
    [dashed, ...rest],
    'steps.draft: has an optional move and no move that isn\'t optional, so a case that takes none of its optional moves stops here: add a move with no "choice" from it, to where such a case goes',
  );
  refuses(
    [dashed, { ...dashed, id: 'w5', to: 'publish' }, plain, ...rest],
    'moves.w5: draft already has an optional move picked by "Legal review" (w1), so this one could never be taken: give each optional move from a step its own choice',
  );
  // a different choice from the same step is fine, and so is the same choice from another step
  assert.equal(
    parseFlow(doc([dashed, { ...dashed, id: 'w5', to: 'publish', choice: 'Straight to Publish' }, plain, ...rest]))
      .kind,
    'ok',
  );
});

await c.check('a case that picks the path takes it, and one that doesn’t goes the other way', () => {
  assert.equal(pathOf(optionalFlow, 'checked'), 'draft → legal → publish');
  assert.equal(pathOf(optionalFlow, 'straight'), 'draft → publish');
  const two = flowOf(
    [dashed, { ...dashed, id: 'w5', to: 'done', choice: 'Cancel', cards: ['draft'] }, plain, ...rest],
    {
      cases: [{ id: 'cancelled', name: 'Cancelled', choices: { draft: 'Cancel' } }],
    },
  );
  assert.equal(
    runCase(two, two.cases[0] ?? assert.fail()).end,
    'done',
    'two optional paths from one step each take a case',
  );
});

await c.check(
  'Carry on finishes a step without taking an optional path, even when the case’s own choice is one',
  () => {
    const kase = optionalFlow.cases.find(k => k.id === 'checked') ?? assert.fail();
    const moveOf = (s: ReturnType<typeof start>) => s.events.findLast(e => e.kind === 'move');
    const begun = start(optionalFlow, kase);
    assert.equal(moveOf(act(begun, 'draft'))?.move, 'w1', 'on its own the case takes the path');
    assert.equal(moveOf(act(begun, 'draft', 'Legal review'))?.move, 'w1', 'and when it is picked');
    const carried = act(begun, 'draft', CARRY_ON);
    assert.equal(moveOf(carried)?.move, 'w2', 'Carry on takes the way on, though the case’s own choice is the path');
    const finish = carried.events.find(e => e.kind === 'finish');
    assert.ok(finish && !('choice' in finish), 'and records no choice');
    assert.equal(act(begun, 'legal', CARRY_ON), begun, 'a step that isn’t running is left as it is');
    // a plain choice of the case stays its choice: Carry on takes no optional path and nothing else away
    const decides = flowOf(
      [
        { ...dashed, id: 'a', from: 'draft', to: 'legal', choice: 'Ask Legal' },
        { id: 'b', from: 'draft', to: 'done', choice: 'Reject' },
        { id: 'c', from: 'draft', to: 'publish', choice: 'Approve' },
        { id: 'd', from: 'legal', to: 'publish' },
        { id: 'e', from: 'publish', to: 'done' },
      ],
      { cases: [{ id: 'k', name: 'K', choices: { draft: 'Approve' } }] },
    );
    const k = start(decides, decides.cases[0] ?? assert.fail());
    assert.equal(moveOf(act(k, 'draft', CARRY_ON))?.move, 'c', 'the case’s own plain choice still applies');
  },
);

await c.check('a step whose other ways on are all choices offers no Carry on, which would stop the case there', () => {
  const decides = flowOf(
    [
      { ...dashed, choice: 'Ask legal' },
      { id: 'w2', from: 'draft', to: 'publish', choice: 'Approve', cards: ['draft', 'publish'] },
      { id: 'w5', from: 'draft', to: 'done', choice: 'Reject', cards: ['draft'] },
      ...rest,
    ],
    { cases: [{ id: 'asks', name: 'Asks legal', choices: { draft: 'Ask legal' } }] },
  );
  const [asks] = decides.cases;
  assert.ok(asks);
  const [running] = runningOf(start(decides, asks), 'p');
  assert.deepEqual(
    running?.options.map(o => o.choice),
    ['Ask legal', 'Approve', 'Reject'],
  );
  assert.equal(running?.carryOn, undefined);
});

await c.check('Walk through offers each choice and Carry on, and replays Carry on on either side', () => {
  const kase = optionalFlow.cases.find(k => k.id === 'straight') ?? assert.fail();
  const [running] = runningOf(start(optionalFlow, kase), 'p');
  assert.deepEqual(running?.options, [{ choice: 'Legal review', own: false, optional: true }]);
  assert.deepEqual(running?.carryOn, { own: true }, 'Carry on is what this case does when it picks nothing');
  const checked = optionalFlow.cases.find(k => k.id === 'checked') ?? assert.fail();
  const [picking] = runningOf(start(optionalFlow, checked), 'p');
  assert.deepEqual(picking?.options, [{ choice: 'Legal review', own: true, optional: true }]);
  assert.deepEqual(picking?.carryOn, { own: false });
  // a step with no optional path offers no Carry on, and the choices a flow offered before still are
  const plainFlow = flowOf([{ ...dashed, optional: undefined }, plain, ...rest]);
  assert.equal(runningOf(start(plainFlow, checked), 'p')[0]?.carryOn, undefined);
  assert.equal(runningOf(start(plainFlow, checked), 'p')[0]?.options[0]?.optional, false);
  // replay does what was done, in the version it is asked of
  const ops = [{ kind: 'carry', step: 'draft' }] as const;
  assert.deepEqual(
    replay(optionalFlow, checked, [...ops]).events.flatMap(e => (e.kind === 'start' ? [e.step] : [])),
    ['draft', 'publish'],
  );
  assert.deepEqual(
    replay(plainFlow, checked, [...ops]).events.flatMap(e => (e.kind === 'start' ? [e.step] : [])),
    ['draft', 'legal'],
    'a version with no optional path finishes the step as the case would',
  );
  assert.equal(
    replay(optionalFlow, checked, [
      { kind: 'to', at: 0.5 },
      { kind: 'carry', step: 'publish' },
    ]).done,
    false,
  );
});

await c.check('the spec says an optional path is one, with the wire’s words when they say more', () => {
  const spec = (flow: Flow) =>
    specOf(
      flow,
      flow.cases.map(k => runCase(flow, k)),
    );
  const lines = (flow: Flow) =>
    spec(flow)
      .split('\n')
      .filter(l => l.startsWith('- After Draft'));
  assert.deepEqual(lines(optionalFlow), [
    '- After Draft: optionally → Legal review',
    '- After Draft: otherwise → Publish',
  ]);
  const worded = flowOf([{ ...dashed, choice: 'If unsure' }, plain, ...rest], {
    cases: [{ id: 'k', name: 'K', choices: { draft: 'If unsure' } }],
  });
  assert.deepEqual(lines(worded), [
    '- After Draft: optionally → Legal review (If unsure)',
    '- After Draft: otherwise → Publish',
  ]);
  assert.ok(!spec(worded).includes('if chosen'), 'and not the clumsy form');
});

await c.check('Cases, compare and the case editor say a path is optional', () => {
  const [move] = optionalFlow.moves;
  assert.deepEqual(moveWords(optionalFlow, move ?? assert.fail()), { path: 'Draft → Legal review', how: 'optional' });
  const worded = flowOf([{ ...dashed, choice: 'If unsure' }, plain, ...rest], {
    cases: [{ id: 'k', name: 'K', choices: { draft: 'If unsure' } }],
  });
  assert.deepEqual(moveWords(worded, worded.moves[0] ?? assert.fail()), {
    path: 'Draft → Legal review',
    how: 'optional, chosen as If unsure',
  });
  const plainMove = optionalFlow.moves[1] ?? assert.fail();
  assert.deepEqual(
    moveWords(optionalFlow, plainMove),
    { path: 'Draft → Publish', how: '' },
    'a plain move is as it was',
  );
  // a path first built as a choice called Skip, then built as the optional path it is
  const was = flowOf([{ ...dashed, optional: undefined, choice: 'Skip' }, plain, ...rest], {
    cases: [{ id: 'k', name: 'K', choices: { draft: 'Skip' } }],
  });
  const now = flowOf([{ ...dashed, choice: 'Legal review' }, plain, ...rest], { cases: [{ id: 'k', name: 'K' }] });
  const said = changeLines(was, now).join('\n');
  assert.ok(said.includes('an optional path (was not optional)'), said);
  assert.equal(choiceLabel(optionalFlow, 'draft', 'Legal review'), 'Legal review (optional)');
  const runs = optionalFlow.cases.map(k => runCase(optionalFlow, k));
  assert.equal(roleRows(optionalFlow, runs)[0]?.decides, 'Legal review (optional)', 'and so does the Roles view');
  assert.equal(choiceLabel(was, 'draft', 'Skip'), 'Skip', 'a choice that is not an optional path is listed as it was');
});

// the board's cards as a build is sent them: Draft has a dashed wire to Legal review, and a plain one to Publish
const card = (id: string, title: string, wires: Raw[] = [], more: Raw = {}) => ({
  id,
  type: 'note',
  title,
  ...more,
  ...(wires.length ? { wires } : {}),
});
const boardOf = (cards: Raw[]) => readBoardBrief({ v: 1, cards }) ?? assert.fail('the board reads');
const sent = boardOf([
  card('draft', 'Draft', [
    { to: 'legal', arrow: 'end', optional: true },
    { to: 'publish', arrow: 'end' },
  ]),
  card('legal', 'Legal review', [{ to: 'publish', arrow: 'end' }]),
  card('publish', 'Publish'),
]);

await c.check('the check after a build finds a dashed wire built as a path every case takes', () => {
  assert.deepEqual(misreadWires(sent, optionalFlow), [], 'a path built as optional is read');
  const misread = flowOf([{ ...dashed, optional: undefined, choice: 'Legal review' }, plain, ...rest]);
  assert.deepEqual(misreadWires(sent, misread), [{ wire: 'dashed', from: 'Draft', to: 'Legal review' }]);
  // a wire whose cards made no move is not its business
  const none = flowOf([plain, rest[1] ?? assert.fail()], { cases: [] });
  assert.deepEqual(misreadWires(sent, none), []);
  // a move that goes the wire's way but is a different wire's is not the dashed one's
  const other = flowOf([{ ...dashed, cards: ['draft'] }, plain, ...rest]);
  assert.deepEqual(misreadWires(sent, other), [], 'a move that names only one of the cards was not made from the wire');
});

await c.check('the check reads the wire’s direction, in each arrow, and each dashed wire of a card', () => {
  const back = boardOf([
    card('draft', 'Draft', [{ to: 'legal', arrow: 'start', optional: true }]),
    card('legal', 'Legal review'),
    card('publish', 'Publish'),
  ]);
  const legalToDraft = (optional: boolean): Raw => ({
    id: 'back',
    from: 'legal',
    to: 'draft',
    choice: 'Back to Draft',
    ...(optional ? { optional: true } : {}),
    cards: ['draft', 'legal'],
  });
  const loop = (optional: boolean) => flowOf([dashed, legalToDraft(optional), plain, ...rest], { cases: [] });
  assert.deepEqual(
    misreadWires(back, loop(true)),
    [],
    'start is a move from the card it points from, back to this one',
  );
  assert.deepEqual(misreadWires(back, loop(false)), [{ wire: 'dashed', from: 'Legal review', to: 'Draft' }]);
  const both = boardOf([
    card('draft', 'Draft', [{ to: 'legal', arrow: 'both', optional: true }]),
    card('legal', 'Legal review'),
    card('publish', 'Publish'),
  ]);
  assert.deepEqual(misreadWires(both, loop(true)), [], 'both is a move each way');
  assert.deepEqual(
    misreadWires(both, loop(false)),
    [{ wire: 'dashed', from: 'Legal review', to: 'Draft' }],
    'each way on its own',
  );
  const noArrow = boardOf([
    card('draft', 'Draft', [{ to: 'legal', arrow: 'none', optional: true }]),
    card('legal', 'Legal review'),
    card('publish', 'Publish'),
  ]);
  assert.deepEqual(misreadWires(noArrow, loop(false)), [], 'a wire with no arrowhead is no move');
  const hierarchy = boardOf([
    card('draft', 'Draft', [{ to: 'legal', arrow: 'end', optional: true, kind: 'hierarchy' }]),
    card('legal', 'Legal review'),
    card('publish', 'Publish'),
  ]);
  const misread = flowOf([{ ...dashed, optional: undefined, choice: 'Legal review' }, plain, ...rest]);
  assert.deepEqual(
    misreadWires(hierarchy, misread),
    [{ wire: 'hierarchy', from: 'Draft', to: 'Legal review' }],
    'a hierarchy wire is no optional path, but a part built as a path is told as that',
  );
  const dashedTwice = boardOf([
    card('draft', 'Draft', [
      { to: 'legal', arrow: 'end', optional: true },
      { to: 'publish', arrow: 'end', optional: true, label: 'Rush it' },
    ]),
    card('legal', 'Legal review'),
    card('publish', 'Publish'),
  ]);
  const second: Raw = { id: 'w5', from: 'draft', to: 'publish', choice: 'Rush it', cards: ['draft', 'publish'] };
  const onlyFirst = flowOf([dashed, second, { ...plain, id: 'w6', to: 'done' }, ...rest]);
  assert.deepEqual(
    misreadWires(dashedTwice, onlyFirst),
    [{ wire: 'dashed', from: 'Draft', to: 'Publish' }],
    'the second wire is the misread one',
  );
  // a wire to a card the build was not sent has no other end to read
  const away = boardOf([card('draft', 'Draft', [{ to: 'elsewhere', arrow: 'end', optional: true }])]);
  assert.deepEqual(misreadWires(away, misread), []);
});

await c.check('a card is named as the board calls it, and a part of the flow that is not a card is its step’s', () => {
  const sections = boardOf([
    card('s1', '', [{ to: 's2', arrow: 'end', optional: true }], { type: 'section', name: 'Drafters' }),
    card('s2', '', [], { type: 'section', name: 'Lawyers' }),
    card('list', 'Checks', [{ to: 'publish', arrow: 'end', optional: true }], { type: 'checklist', items: [] }),
    card('publish', 'Publish'),
  ]);
  const flow = flowOf(
    [
      { id: 'a', from: 'draft', to: 'legal', choice: 'Lawyers', cards: ['s1', 's2'] },
      { id: 'b', from: 'draft', to: 'publish', cards: ['draft', 'publish'] },
      { id: 'c', from: 'legal', to: 'publish', choice: 'Publish', cards: ['list', 'publish'] },
      { id: 'd', from: 'publish', to: 'done', cards: ['publish'] },
    ],
    { cases: [] },
  );
  // the lane's steps name the section among their cards, and a checklist's step names the checklist
  const withCards: Flow = {
    ...flow,
    steps: flow.steps.map(s => ({ ...s, cards: s.id === 'draft' ? ['s1'] : s.id === 'legal' ? ['s2', 'list'] : [] })),
  };
  assert.deepEqual(misreadWires(sections, withCards), [
    { wire: 'dashed', from: 'Drafters', to: 'Lawyers' },
    { wire: 'dashed', from: 'Checks', to: 'Publish' },
  ]);
});

c.done();
console.log('OPTIONAL PATHS OK');
