// The check after a process build reads a wire's kind as well as its dash. A flow wire is a move whatever its arrowheads,
// each way only with both; a hierarchy wire, with an arrowhead at its end or its start, is never one, its card being part
// of its parent's step; a plain wire is a move only with an arrowhead; a dashed one that is a move is an optional move. A
// wire read wrongly is named by its two cards (a dashed one built as a path every case takes, a flow one with no path, a
// hierarchy one as a path); one read as it should be, a plain one that made no move, a wire to a card the build left out
// altogether and a wire between two cards of one step are no business of the check. In Node, with no app.
import assert from 'node:assert';
import { readBoardBrief } from '../src/kit/process/engine/board.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { type Misread, misreadWires } from '../src/kit/process/engine/wireReading.ts';
import { checks } from './support/checks.ts';

const c = checks();
type Raw = Record<string, unknown>;

const card = (id: string, title: string, wires: Raw[] = []) => ({
  id,
  type: 'note',
  title,
  ...(wires.length ? { wires } : {}),
});
const boardOf = (cards: Raw[]) => readBoardBrief({ v: 1, cards }) ?? assert.fail('the board reads');

// Draft, Publish, and a note called Check the links; steps and moves as a build leaves them
type Step = { id: string; cards: string[] };
const flowOf = (steps: Step[], moves: [string, string, string][]): Flow => {
  const p = parseFlow({
    v: 1,
    name: 'Document',
    people: [{ id: 'p', name: 'Priya' }],
    steps: steps.map(s => ({ ...s, name: s.id, by: 'p', takes: 1 })),
    ends: [],
    moves: moves.map(([id, from, to]) => ({ id, from, to, cards: [from, to] })),
    cases: [],
  });
  return p.kind === 'ok' ? p.flow : assert.fail(p.kind === 'bad' ? p.errors.join('\n') : 'blank');
};
const sent = (draftWires: Raw[], links: Raw[] = []) =>
  boardOf([card('draft', 'Draft', draftWires), card('publish', 'Publish', links), card('links', 'Check the links')]);
const twoSteps = [
  { id: 'draft', cards: ['draft'] },
  { id: 'publish', cards: ['publish'] },
];
const none: Misread[] = [];
const flowNo = (from: string, to: string): Misread => ({ wire: 'flow', from, to });

await c.check('a flow wire is a move whatever its arrowheads, so one that made none is told', () => {
  for (const arrow of ['none', 'end'])
    assert.deepEqual(
      misreadWires(sent([{ to: 'publish', arrow, kind: 'flow' }]), flowOf(twoSteps, [['m', 'draft', 'publish']])),
      none,
      arrow,
    );
  const noMove = flowOf(twoSteps, [['m', 'publish', 'draft']]);
  for (const arrow of ['none', 'end'])
    assert.deepEqual(
      misreadWires(sent([{ to: 'publish', arrow, kind: 'flow' }]), noMove),
      [flowNo('Draft', 'Publish')],
      `${arrow}: a move the other way is not this wire's`,
    );
});

await c.check('a flow wire with both is a move each way, and each way is told on its own', () => {
  const board = sent([{ to: 'publish', arrow: 'both', kind: 'flow' }]);
  assert.deepEqual(
    misreadWires(
      board,
      flowOf(twoSteps, [
        ['a', 'draft', 'publish'],
        ['b', 'publish', 'draft'],
      ]),
    ),
    none,
  );
  assert.deepEqual(misreadWires(board, flowOf(twoSteps, [['a', 'draft', 'publish']])), [flowNo('Publish', 'Draft')]);
  assert.deepEqual(misreadWires(board, flowOf(twoSteps, [['b', 'publish', 'draft']])), [flowNo('Draft', 'Publish')]);
  const one = sent([{ to: 'publish', arrow: 'end', kind: 'flow' }]);
  assert.deepEqual(misreadWires(one, flowOf(twoSteps, [['a', 'draft', 'publish']])), none, 'end is one way only');
});

await c.check('a hierarchy wire is never a move, with an arrowhead at its end or its start', () => {
  const kept = flowOf(
    [
      { id: 'draft', cards: ['draft'] },
      { id: 'publish', cards: ['publish', 'links'] },
    ],
    [['m', 'draft', 'publish']],
  );
  const asStep = flowOf(
    [...twoSteps, { id: 'links', cards: ['links'] }],
    [
      ['m', 'draft', 'publish'],
      ['n', 'publish', 'links'],
    ],
  );
  for (const arrow of ['none', 'end', 'start', 'both']) {
    const board = sent([], [{ to: 'links', arrow, kind: 'hierarchy' }]);
    assert.deepEqual(misreadWires(board, kept), none, `${arrow}: a part kept in its parent's step`);
    assert.deepEqual(
      misreadWires(board, asStep),
      [{ wire: 'hierarchy', from: 'Publish', to: 'Check the links' }],
      `${arrow}: a part built as a path from its parent`,
    );
  }
  const back = flowOf(
    [...twoSteps, { id: 'links', cards: ['links'] }],
    [
      ['m', 'draft', 'publish'],
      ['n', 'links', 'publish'],
    ],
  );
  assert.deepEqual(
    misreadWires(sent([], [{ to: 'links', arrow: 'start', kind: 'hierarchy' }]), back),
    [{ wire: 'hierarchy', from: 'Publish', to: 'Check the links' }],
    'a path from the part to its parent is a path too, and the wire is named from its parent as it is listed',
  );
});

await c.check(
  'a hierarchy wire is no business of the check when another wire joins the two cards, or the part has moves of its own',
  () => {
    const asStep = flowOf(
      [...twoSteps, { id: 'links', cards: ['links'] }],
      [
        ['m', 'draft', 'publish'],
        ['n', 'publish', 'links'],
      ],
    );
    const joined = sent(
      [],
      [
        { to: 'links', arrow: 'end', kind: 'hierarchy' },
        { to: 'links', arrow: 'end' },
      ],
    );
    assert.deepEqual(misreadWires(joined, asStep), none, 'a plain wire between them says it is a move');
    const own = flowOf(
      [...twoSteps, { id: 'links', cards: ['links'] }],
      [
        ['m', 'draft', 'publish'],
        ['o', 'links', 'draft'],
      ],
    );
    assert.deepEqual(
      misreadWires(sent([], [{ to: 'links', arrow: 'end', kind: 'hierarchy' }]), own),
      none,
      'its own moves are its own',
    );
    const dashedPart = sent([], [{ to: 'links', arrow: 'end', kind: 'hierarchy', optional: true }]);
    assert.deepEqual(
      misreadWires(
        dashedPart,
        flowOf(
          [
            { id: 'draft', cards: ['draft'] },
            { id: 'publish', cards: ['publish', 'links'] },
          ],
          [['m', 'draft', 'publish']],
        ),
      ),
      none,
      'a dashed part kept in its step is as a part should be: the reply says it is done only sometimes',
    );
  },
);

await c.check(
  'a dashed flow wire is an optional move with an arrowhead or none, and a flow wire with no move is told first',
  () => {
    for (const arrow of ['none', 'end']) {
      const board = sent([{ to: 'publish', arrow, kind: 'flow', optional: true }]);
      const plainMove = flowOf(twoSteps, [['m', 'draft', 'publish']]);
      assert.deepEqual(misreadWires(board, plainMove), [{ wire: 'dashed', from: 'Draft', to: 'Publish' }], arrow);
      assert.deepEqual(
        misreadWires(board, flowOf(twoSteps, [['m', 'publish', 'draft']])),
        [flowNo('Draft', 'Publish')],
        arrow,
      );
    }
  },
);

await c.check(
  'a plain wire is a move only with an arrowhead, and one that made no move is not the check’s business',
  () => {
    const noMove = flowOf(twoSteps, [['m', 'publish', 'draft']]);
    const made = flowOf(twoSteps, [['m', 'draft', 'publish']]);
    for (const arrow of ['none', 'end']) {
      const board = sent([{ to: 'publish', arrow }]);
      assert.deepEqual(misreadWires(board, noMove), none, `${arrow}: no move, no line`);
      assert.deepEqual(misreadWires(board, made), none, `${arrow}: a move made, nothing wrong`);
    }
  },
);

await c.check('a flow wire to a card the build left out, or between two cards of one step, is not told', () => {
  const board = sent([{ to: 'publish', arrow: 'end', kind: 'flow' }]);
  assert.deepEqual(
    misreadWires(
      board,
      flowOf(
        [
          { id: 'draft', cards: ['draft'] },
          { id: 'other', cards: ['links'] },
        ],
        [['m', 'draft', 'other']],
      ),
    ),
    none,
    'Publish is in no step',
  );
  assert.deepEqual(
    misreadWires(
      board,
      flowOf(
        [
          { id: 'both', cards: ['draft', 'publish'] },
          { id: 'other', cards: ['links'] },
        ],
        [['m', 'both', 'other']],
      ),
    ),
    none,
    'one step holds both',
  );
  const away = boardOf([card('draft', 'Draft', [{ to: 'elsewhere', arrow: 'end', kind: 'flow' }])]);
  assert.deepEqual(
    misreadWires(away, flowOf(twoSteps, [['m', 'draft', 'publish']])),
    none,
    'a wire to a card not sent',
  );
});

c.done();
console.log('WIRE READING OK');
