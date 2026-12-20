// Drawing Myra's swim lanes again, and on a board that has lanes already (#464): the same lanes reuse the sections and the title
// and move nothing, a section of a lane's name that holds only the chart's cards is reused and one that holds more is not, a
// card two lanes list stays in the first and a lane with no known card is no section, a bad lane drops alone, and the cards
// and sections count toward a plan and one Undo takes them all back. In Node: the plan works on a copy of the board's lists.
// tests/replyLanes.ts has how the lanes land, and tests/chartLanes.ts the layout.
import './support/nodePage.ts';
import assert from 'node:assert';
import { asksFirst, weigh } from '../src/shared/askFirst.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import type { Card } from '../src/shared/model.ts';
import { cardsIn, parseReply } from '../src/shared/myraReply.ts';
import { sitsIn } from '../src/shared/processSeed.ts';
import { planDo, planUndo } from '../src/shared/replyUndo.ts';
import { namedIn } from '../src/web/myra/plan.ts';
import { byTitle, type Lists, lane, note, planned } from './support/chartPlan.ts';
import { checks } from './support/checks.ts';
import { EMPTY, LEAVE, lanesOf, step } from './support/laneChart.ts';

const c = checks();

await c.check('drawing the same lanes again reuses the sections and the title, moves nothing, and adds nothing', () => {
  const first = planned(EMPTY, LEAVE).b;
  const idOf = (t: string) => byTitle(first, t).id;
  const again = {
    charts: [
      {
        shape: 'lanes',
        name: 'Leave request',
        lanes: [
          { name: 'Employee', cards: [idOf('Start'), idOf('Ask for leave')] },
          { name: 'Manager', cards: [idOf('Approve the request')] },
          { name: 'HR', cards: [idOf('Record the leave'), idOf('End')] },
          { name: 'Director', cards: [idOf('Approve long leave')] },
        ],
      },
    ],
  };
  const { b } = planned(first, again);
  assert.deepStrictEqual(
    b.cards.map(k => k.id),
    first.cards.map(k => k.id),
    'the same cards: no second section and no second title',
  );
  assert.deepStrictEqual(b.cards, first.cards, 'and each where it was, at the size it was');
  const bigger = planned(first, {
    ...again,
    add: [step('archive', 'Archive')],
    connect: [[idOf('End'), 'archive']],
    charts: [
      {
        ...again.charts[0],
        lanes: again.charts[0]?.lanes.map(l => (l.name === 'HR' ? { ...l, cards: [...l.cards, 'archive'] } : l)),
      },
    ],
  }).b;
  assert.deepStrictEqual(
    lanesOf(bigger).map(s => s.id),
    lanesOf(first).map(s => s.id),
    'a step added to a lane grows the section it has',
  );
  const hr = lanesOf(bigger).find(s => s.name === 'HR');
  assert.ok(hr && sitsIn(hr, byTitle(bigger, 'Archive')), 'and the new step is in it');
  assert.strictEqual(bigger.cards.filter(k => k.type === 'bigTitle').length, 1, 'with the one title');
  assert.ok(byTitle(bigger, 'Archive').x > byTitle(bigger, 'End').x, 'after End, wired from it');
});

await c.check(
  'a section of a lane’s name that holds only the chart’s cards is reused, and one that holds more is not',
  () => {
    const board = (extra: Card[]): Lists => ({
      cards: [lane('Manager', 1000, 1000, 500, 400), note('Approve the request', 1100, 1100), ...extra],
      tray: [],
      wires: [],
    });
    const mine = planned(board([]), {
      ...LEAVE,
      connect: LEAVE.connect.map(w =>
        w.a === 'approve' || w.b === 'approve'
          ? {
              ...w,
              a: w.a === 'approve' ? 'Approve the request' : w.a,
              b: w.b === 'approve' ? 'Approve the request' : w.b,
            }
          : w,
      ),
      add: LEAVE.add.filter(s => s.key !== 'approve'),
      charts: [
        {
          ...LEAVE.charts[0],
          lanes: LEAVE.charts[0]?.lanes.map(l => (l.name === 'Manager' ? { ...l, cards: ['Approve the request'] } : l)),
        },
      ],
    }).b;
    const managers = lanesOf(mine).filter(s => s.name === 'Manager');
    assert.strictEqual(managers.length, 1, 'one Manager lane, not two');
    assert.strictEqual(managers[0]?.id, 'Manager', 'the one that was there, resized and moved');
    assert.strictEqual(lanesOf(mine).length, 4);
    const step = byTitle(mine, 'Approve the request');
    assert.ok(managers[0] && sitsIn(managers[0], step), 'with the step in it');
    assert.notDeepStrictEqual([managers[0]?.x, managers[0]?.w], [1000, 500], 'resized to the lanes');
    const theirs = planned(board([note('Their own note', 1200, 1250)]), {
      ...LEAVE,
      add: LEAVE.add.filter(s => s.key !== 'approve'),
      connect: LEAVE.connect.map(w => ({
        ...w,
        a: w.a === 'approve' ? 'Approve the request' : w.a,
        b: w.b === 'approve' ? 'Approve the request' : w.b,
      })),
      charts: [
        {
          ...LEAVE.charts[0],
          lanes: LEAVE.charts[0]?.lanes.map(l => (l.name === 'Manager' ? { ...l, cards: ['Approve the request'] } : l)),
        },
      ],
    }).b;
    const own = theirs.cards.find(k => k.id === 'Manager');
    assert.deepStrictEqual(
      own && [own.x, own.y, own.w, own.h],
      [1000, 1000, 500, 400],
      'a section that holds a card of theirs too is theirs, and stays as it is',
    );
    assert.strictEqual(
      lanesOf(theirs).filter(s => s.name === 'Manager').length,
      2,
      'and the chart gets a lane of its own',
    );
  },
);

await c.check('a card two lanes list stays in the first, and a lane with no known card is no section', () => {
  const two = {
    add: [step('a', 'A'), step('b', 'B'), step('c', 'C')],
    connect: [
      ['a', 'b'],
      ['b', 'c'],
    ],
    charts: [
      {
        shape: 'lanes',
        lanes: [
          { name: 'One', cards: ['a', 'b'] },
          { name: 'Two', cards: ['b', 'c'] },
          { name: 'Nobody', cards: ['ghost', 'nope'] },
          { name: 'Dupes only', cards: ['a', 'c'] },
        ],
      },
    ],
  };
  const { b } = planned(EMPTY, two);
  assert.deepStrictEqual(
    lanesOf(b).map(s => s.name),
    ['One', 'Two'],
    'a lane of unknown cards, or of cards already placed, has no section',
  );
  const [one, twoLane] = lanesOf(b);
  assert.ok(
    one && sitsIn(one, byTitle(b, 'B')) && !sitsIn(one, byTitle(b, 'C')),
    'B stays in the first lane that lists it',
  );
  assert.ok(twoLane && sitsIn(twoLane, byTitle(b, 'C')), 'and C is in the second');
  const unknown = planned(EMPTY, { charts: [{ shape: 'lanes', lanes: [{ name: 'Ghosts', cards: ['x', 'y'] }] }] }).b;
  assert.deepStrictEqual(unknown, EMPTY, 'a chart of no known card changes nothing');
  const alone = planned(
    { cards: [note('only')], tray: [], wires: [] },
    { charts: [{ shape: 'lanes', name: 'One', lanes: [{ name: 'Me', cards: ['only'] }] }] },
  ).b;
  assert.deepStrictEqual(
    alone.cards,
    [note('only')],
    'with fewer than two cards it is no chart, as a flow of one is not',
  );
});

await c.check(
  'a bad lane drops alone, and a chart whose lanes are no list drops with nothing else of the reply',
  () => {
    const ok = { name: 'Employee', cards: ['a', 'b'] };
    const got = parseReply({
      say: 'hi',
      charts: [
        {
          shape: 'lanes',
          name: 'Chart',
          lanes: [
            ok,
            { name: '', cards: ['x'] },
            { name: '  ', cards: ['x'] },
            { name: 'No cards' },
            { cards: ['x'] },
            'x',
            { name: 'Cards', cards: 'a' },
            { name: 'Two', cards: ['c'], more: 1 },
          ],
        },
        { shape: 'lanes', lanes: 'Employee' },
        { shape: 'lanes' },
        { shape: 'flow', cards: ['a', 'b'] },
      ],
    });
    assert.strictEqual(got.say, 'hi', 'the rest of the reply stays');
    assert.strictEqual(got.charts?.length, 2, 'the chart whose lanes are no list went, and the one with none');
    const [lanes, flow] = got.charts ?? [];
    assert.deepStrictEqual(
      lanes?.shape === 'lanes' ? lanes.lanes : [],
      [ok, { name: 'Two', cards: ['c'] }],
      'five bad lanes went and the two good ones stayed, without a field she was not asked for',
    );
    assert.strictEqual(flow?.shape, 'flow');
    assert.deepStrictEqual(lanes && cardsIn(lanes), ['a', 'b', 'c'], 'the cards a chart names, lane by lane');
    assert.deepStrictEqual(flow && cardsIn(flow), ['a', 'b']);
  },
);

await c.check('the cards and lanes of a chart count toward a plan, and one Undo takes them all back', () => {
  const asks = (board: Lists, json: unknown) => {
    const plan = planned(board, json),
      record = recordOf(listsOf(board), plan.b),
      set = changeSet(record, { named: namedIn(plan.reply), skipped: [] });
    return { cards: weigh(record, set).cards, asks: asksFirst(weigh(record, set)) };
  };
  assert.deepStrictEqual(
    asks(EMPTY, LEAVE),
    { cards: 11, asks: true },
    'six steps, four lanes and the title are eleven, which waits as a plan',
  );
  const small = {
    add: [step('a', 'A'), step('b', 'B'), step('c', 'C')],
    connect: [
      ['a', 'b'],
      ['b', 'c'],
    ],
    charts: [
      {
        shape: 'lanes',
        name: 'Small',
        lanes: [
          { name: 'One', cards: ['a', 'b'] },
          { name: 'Two', cards: ['c'] },
        ],
      },
    ],
  };
  assert.deepStrictEqual(
    asks(EMPTY, small),
    { cards: 6, asks: false },
    'three steps, two lanes and the title go ahead',
  );
  assert.ok(namedIn(planned(EMPTY, small).reply).has('c'), 'every card of every lane is named, so a move is a move');

  const board: Lists = { cards: [note('x'), note('a0', 900, 500)], tray: [], wires: [] };
  const plan = planned(board, {
    ...small,
    connect: [['a0', 'a'], ...small.connect],
    charts: [
      {
        shape: 'lanes',
        name: 'Small',
        lanes: [
          { name: 'One', cards: ['a0', 'a', 'b'] },
          { name: 'Two', cards: ['c'] },
        ],
      },
    ],
  });
  const record = recordOf(listsOf(board), plan.b);
  assert.strictEqual(record.cards.length, 6, 'three new steps, two lanes and the title: the card that was there stays');
  const done = planDo(record, board, new Set());
  assert.strictEqual(done.lists.cards.length, 8, 'Do it lands them beside the two that were there');
  const back = planUndo(record, done.lists, new Set());
  assert.deepStrictEqual(back.lists.cards, board.cards, 'the board is as it was, down to where each card sat');
  assert.deepStrictEqual(back.lists.wires, board.wires);
});

c.done();
console.log('REPLY LANES AGAIN OK');
