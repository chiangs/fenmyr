// Myra can answer with a chart (#464): her reply's `charts` names cards, by id or by the key of a card she adds in that reply,
// and the app lays them out with layoutChart from the wires among them, so she never guesses pixels. A chart of new cards
// goes at the empty spot nearest the view, framed by a section named for it; one of cards that were on the board is laid out
// where they were, so "tidy this flow chart" stays put. A tree leaves a dashed wire out where its card has a solid one.
// In Node: the plan works on a copy of the board's lists. tests/replyChartsApply.ts has the rest: process boards, plans, Undo.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { sitsIn } from '../src/shared/processSeed.ts';
import {
  apart,
  byTitle,
  keys,
  lane,
  leave,
  noOverlaps,
  note,
  planned,
  sections,
  steps,
  topLeft,
  wire,
} from './support/chartPlan.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('a bad chart drops alone, and a reply with no charts, or a field that is not a list, has none', () => {
  const ok = { shape: 'flow', name: 'Leave', cards: ['a', 'b'] };
  assert.deepStrictEqual(parseReply({ charts: [ok] }).charts, [ok]);
  const got = parseReply({
    say: 'hi',
    charts: [
      ok,
      { shape: 'ring', cards: ['a'] },
      'x',
      { shape: 'tree', cards: 'a' },
      { shape: 'tree', name: 5, cards: ['c'] },
    ],
  });
  assert.strictEqual(got.say, 'hi', 'the rest of the reply stays');
  assert.deepStrictEqual(got.charts, [ok, { shape: 'tree', name: undefined, cards: ['c'] }], 'three bad entries went');
  for (const odd of ['a', 7, null, {}]) {
    const none = parseReply({ say: 'hi', charts: odd });
    assert.strictEqual(none.say, 'hi', `${JSON.stringify(odd)} leaves the rest of the reply`);
    assert.strictEqual(none.charts, undefined, JSON.stringify(odd));
  }
  assert.strictEqual(parseReply({ say: 'hi' }).charts, undefined);
});

await c.check(
  'a flow chart from nothing lands laid out, clear of the cards there, in a section holding its cards',
  () => {
    const { b } = planned({ cards: [note('x'), note('dup')], tray: [], wires: [] }, leave);
    const mine = keys.map((_, i) => byTitle(b, steps[i]?.title ?? ''));
    const [section, ...others] = sections(b);
    assert.ok(section && !others.length, 'one section');
    assert.strictEqual(section.name, 'Leave request');
    assert.strictEqual(b.cards[0], section, 'first in the stack, so behind what it holds');
    assert.ok(
      mine.every(m => sitsIn(section, m)),
      'every card of the chart sits in it',
    );
    noOverlaps(mine);
    const there = b.cards.filter(x => x.id === 'x' || x.id === 'dup');
    assert.ok(
      there.every(t => apart(section, t)),
      'the section is clear of the cards that were there',
    );
    assert.deepStrictEqual(
      there.map(t => [t.x, t.y]),
      [
        [0, 0],
        [0, 0],
      ],
      'and they stay',
    );
    const at = (title: string) => byTitle(b, title);
    for (const [from, to] of [
      ['Request', 'Check'],
      ['Check', 'Approve'],
      ['Check', 'Reject'],
      ['Approve', 'Done'],
    ])
      assert.ok(at(to ?? '').x > at(from ?? '').x, `${from} comes before ${to}`);
    assert.strictEqual(
      Math.min(...mine.map(m => m.x)),
      at('Request').x,
      'she listed Request first, so it starts the chart',
    );
    assert.strictEqual(b.wires.length, 4, 'every wire she drew is there');
    assert.deepStrictEqual(
      b.wires.map(w => [w.kind, w.label ?? null, w.dash ?? false, w.arrow ?? false]),
      [
        ['flow', null, false, true],
        ['flow', 'under 5 days', false, true],
        ['flow', 'over 5 days', true, true],
        ['flow', null, false, true],
      ],
      'with the kind, words and dash she gave them',
    );
  },
);

await c.check('a chart with no name gets no section, and the card she lists once is laid out once', () => {
  const { b } = planned(
    { cards: [], tray: [], wires: [] },
    { ...leave, charts: [{ shape: 'flow', cards: [...keys, 'req', 'check'] }] },
  );
  assert.deepStrictEqual(sections(b), []);
  assert.strictEqual(b.cards.length, 5);
  noOverlaps(b.cards);
  assert.ok(byTitle(b, 'Done').x > byTitle(b, 'Request').x);
});

await c.check('a tree puts a card under its solid parent, whatever dashed wire reaches it from lower down', () => {
  const tree = {
    add: ['Boss', 'Lead', 'Dev', 'Intern', 'Hiring'].map(t => ({ type: 'note', title: t, key: t })),
    connect: [
      { a: 'Boss', b: 'Lead', kind: 'hierarchy' },
      { a: 'Lead', b: 'Dev', kind: 'hierarchy' },
      { a: 'Lead', b: 'Intern', kind: 'hierarchy' },
      // a dotted line from a manager who sits a level below the intern's own
      { a: 'Dev', b: 'Intern', kind: 'hierarchy', dash: true },
      // a role not filled yet: its only wire is dashed, and it still hangs from it
      { a: 'Boss', b: 'Hiring', kind: 'hierarchy', dash: true },
    ],
    charts: [{ shape: 'tree', name: 'Team', cards: ['Boss', 'Lead', 'Dev', 'Intern', 'Hiring'] }],
  };
  const { b } = planned({ cards: [], tray: [], wires: [] }, tree);
  const at = (t: string) => byTitle(b, t);
  assert.ok(at('Lead').y > at('Boss').y, 'Lead under Boss');
  assert.strictEqual(
    at('Intern').y,
    at('Dev').y,
    'Intern is beside Dev, under Lead, not under the dotted-line manager',
  );
  assert.ok(at('Dev').y > at('Lead').y);
  assert.strictEqual(at('Hiring').y, at('Lead').y, 'the role with only a dashed wire hangs from Boss, level with Lead');
  assert.strictEqual(b.wires.filter(w => w.dash).length, 2, 'both dashed wires are still drawn');
  noOverlaps(b.cards.filter(x => x.type === 'note'));
});

await c.check('a tree reads a Hierarchy wire from its parent, even when it was drawn from the child up', () => {
  const board = {
    cards: [note('boss', 300, 100), note('emp', 100, 500)],
    tray: [],
    wires: [wire('w', 'emp', 'boss', { kind: 'hierarchy', angled: true })],
  };
  const { b } = planned(board, { charts: [{ shape: 'tree', cards: ['boss', 'emp'] }] });
  const [boss, emp] = [byTitle(b, 'boss'), byTitle(b, 'emp')];
  assert.ok(boss.y < emp.y, 'the card higher up stays the parent');
  assert.deepStrictEqual(b.wires, board.wires, 'and the wire is as it was');
});

await c.check('with every card wired in, the chart starts from the card she lists first', () => {
  const loop = (order: string[]) => ({
    add: [
      { type: 'note', title: 'Submit', key: 'submit' },
      { type: 'note', title: 'Review', key: 'review' },
      { type: 'note', title: 'Fix', key: 'fix' },
    ],
    connect: [
      ['submit', 'review'],
      ['review', 'fix'],
      ['fix', 'submit'],
    ],
    charts: [{ shape: 'flow', cards: order }],
  });
  for (const [first, second, third] of [
    ['Review', 'Fix', 'Submit'],
    ['Fix', 'Submit', 'Review'],
  ] as const) {
    const key = (t: string) => t.toLowerCase();
    const { b } = planned({ cards: [], tray: [], wires: [] }, loop([first, second, third].map(key)));
    assert.ok(
      byTitle(b, first).x < byTitle(b, second).x && byTitle(b, second).x < byTitle(b, third).x,
      `${first} comes first, then ${second}, then ${third}`,
    );
  }
});

await c.check('a tree keeps its branches in the order they sat, whatever order her wires came in', () => {
  const board = {
    cards: [note('boss', 500, 0), note('right', 900, 410), note('left', 100, 400)],
    tray: [],
    wires: [wire('w1', 'boss', 'right', { kind: 'hierarchy' }), wire('w2', 'boss', 'left', { kind: 'hierarchy' })],
  };
  const { b } = planned(board, { charts: [{ shape: 'tree', cards: ['boss', 'right', 'left'] }] });
  assert.ok(byTitle(b, 'left').x < byTitle(b, 'right').x, 'the one that sat on the left is still on the left');
});

await c.check('cards that were on the board are laid out where they were', () => {
  const board = {
    cards: [
      note('a', 400, 300),
      note('b', 900, 120),
      note('c', 150, 640),
      note('d', 700, 500),
      note('far', 2000, 2000),
    ],
    tray: [],
    wires: [wire('w1', 'a', 'c'), wire('w2', 'a', 'b'), wire('w3', 'c', 'd')],
  };
  const { b } = planned(board, { charts: [{ shape: 'flow', cards: ['a', 'b', 'c', 'd'] }] });
  const mine = ['a', 'b', 'c', 'd'].map(id => byTitle(b, id));
  assert.deepStrictEqual(topLeft(mine), { x: 150, y: 120 }, 'the block keeps the top left its cards had');
  assert.deepStrictEqual(sections(b), [], 'no name, so no section');
  noOverlaps(mine);
  const at = (id: string) => byTitle(b, id);
  assert.ok(at('b').x > at('a').x && at('c').x > at('a').x && at('d').x > at('c').x, 'forward wires go right');
  assert.deepStrictEqual([at('far').x, at('far').y], [2000, 2000], 'a card she did not list stays');
  assert.strictEqual(b.cards.length, board.cards.length);
  assert.deepStrictEqual(b.wires, board.wires, 'the wires are as they were');
});

await c.check('new cards joined to cards on the board lay out with them from where those were', () => {
  const board = {
    cards: [note('a', 400, 300), note('d', 700, 500)],
    tray: [],
    wires: [wire('w1', 'a', 'd')],
  };
  const { b } = planned(board, {
    add: [{ type: 'note', title: 'Next', key: 'n' }],
    connect: [['d', 'n']],
    charts: [{ shape: 'flow', name: 'Steps', cards: ['a', 'd', 'n'] }],
  });
  const mine = ['a', 'd', 'Next'].map(t => byTitle(b, t));
  assert.deepStrictEqual(topLeft(mine), { x: 400, y: 300 }, 'the top left of the two that were there');
  assert.ok(byTitle(b, 'Next').x > byTitle(b, 'd').x);
  const [section] = sections(b);
  assert.ok(section && mine.every(m => sitsIn(section, m)), 'and the section goes round all three');
  assert.deepStrictEqual([section?.x, section?.y], [400 - 36, 300 - 58], 'with the room makeSection leaves');
});

await c.check(
  'a chart of cards on the board moves to the nearest empty spot when it would run into another card',
  () => {
    const step = (title: string, key: string) => ({ type: 'note', title, key });
    const grow = {
      add: [step('N1', 'n1'), step('N2', 'n2')],
      connect: [
        ['e2', 'n1'],
        ['n1', 'n2'],
      ],
      charts: [{ shape: 'flow', name: 'Steps', cards: ['e1', 'e2', 'n1', 'n2'] }],
    };
    const board = (extra: Card[]) => ({
      cards: [note('e1', 0, 0), note('e2', 320, 0), ...extra],
      tray: [],
      wires: [wire('w', 'e1', 'e2')],
    });
    const clear = (b: ReturnType<typeof planned>['b'], others: string[]) => {
      const mine = ['e1', 'e2', 'N1', 'N2'].map(t => byTitle(b, t)),
        [section] = sections(b);
      assert.ok(section && mine.every(m => sitsIn(section, m)), 'the section goes round all four');
      for (const o of others) {
        const other = byTitle(b, o);
        assert.ok(apart(section, other), `the section is clear of ${o}`);
        assert.ok(
          mine.every(m => apart(m, other)),
          `and so is each card`,
        );
      }
      noOverlaps(mine);
      return section;
    };
    // the third step would land on the card beside them
    const wall = planned(board([note('wall', 640, 0)]), grow).b;
    const walled = clear(wall, ['wall']);
    assert.deepStrictEqual([byTitle(wall, 'wall').x, byTitle(wall, 'wall').y], [640, 0], 'the card in the way stays');
    assert.notDeepStrictEqual([walled.x, walled.y], [-36, -58], 'and the chart is not where it was');
    // nothing in the way: it stays where it was
    const free = clear(planned(board([note('wall', 2000, 0)]), grow).b, ['wall']);
    assert.deepStrictEqual([free.x, free.y], [-36, -58], 'with room it stays');
    // a card that only the section's room above would touch
    const above = note('above', 0, -150);
    const framed = clear(planned(board([above]), grow).b, ['above']);
    assert.notDeepStrictEqual([framed.x, framed.y], [-36, -58], 'the room round the cards counts');
    const bare = planned(board([above]), { ...grow, charts: [{ shape: 'flow', cards: ['e1', 'e2', 'n1', 'n2'] }] }).b;
    assert.deepStrictEqual(
      [byTitle(bare, 'e1').x, byTitle(bare, 'e1').y],
      [0, 0],
      'with no section there is no room to keep',
    );
  },
);

await c.check(
  'a chart drawn again keeps the section it has, sized for the new layout, and is renamed when named',
  () => {
    const first = planned({ cards: [], tray: [], wires: [] }, leave).b;
    const ids = steps.map(s => byTitle(first, s.title).id);
    const grow = (name?: string) => ({
      add: [{ type: 'note', title: 'Archive', key: 'arc' }],
      connect: [[byTitle(first, 'Done').id, 'arc']],
      charts: [{ shape: 'flow', ...(name ? { name } : {}), cards: [...ids, 'arc'] }],
    });
    const [was] = sections(first);
    assert.ok(was);
    for (const name of [undefined, 'Leave requests']) {
      const { b } = planned(first, grow(name));
      const [section, ...more] = sections(b);
      assert.ok(section && !more.length, `${name ?? 'unnamed'}: still one section, not a second`);
      assert.strictEqual(section.id, was.id, 'the one it had');
      assert.strictEqual(section.name, name ?? 'Leave request', 'renamed when named, kept when not');
      const mine = [...steps.map(s => s.title), 'Archive'].map(t => byTitle(b, t));
      assert.ok(
        mine.every(m => sitsIn(section, m)),
        'it holds the cards, the new one too',
      );
      const at = topLeft(mine);
      assert.deepStrictEqual([section.x, section.y], [at.x - 36, at.y - 58], 'with the room makeSection leaves');
      assert.strictEqual(section.w, Math.max(...mine.map(m => m.x + m.w)) - at.x + 72);
      assert.strictEqual(b.cards.length, first.cards.length + 1, 'only the new card was added');
    }
  },
);

await c.check('a section that holds more than the chart is left as the person sized it', () => {
  const big = lane('Mine', -100, -100, 1400, 800);
  const board = {
    cards: [big, note('a', 0, 0), note('b', 400, 300), note('other', 800, 500)],
    tray: [],
    wires: [wire('w', 'a', 'b')],
  };
  const { b } = planned(board, { charts: [{ shape: 'flow', cards: ['a', 'b'] }] });
  assert.deepStrictEqual(
    b.cards.find(x => x.id === 'Mine'),
    big,
    'the section is as it was',
  );
  assert.strictEqual(sections(b).length, 1);
  assert.notDeepStrictEqual([byTitle(b, 'b').x, byTitle(b, 'b').y], [400, 300], 'the cards are laid out');
});

await c.check('two charts that name one card: the first keeps it and the second goes on without it', () => {
  const board = {
    cards: [note('a', 0, 0), note('b', 900, 0), note('c', 300, 500), note('d', 1500, 400), note('e', 700, 900)],
    tray: [],
    wires: [wire('w1', 'a', 'b'), wire('w2', 'b', 'c'), wire('w3', 'c', 'd'), wire('w4', 'd', 'e')],
  };
  const both = planned(board, {
    charts: [
      { shape: 'flow', name: 'First', cards: ['a', 'b', 'c'] },
      { shape: 'flow', name: 'Second', cards: ['c', 'd', 'e'] },
    ],
  }).b;
  const alone = planned(board, { charts: [{ shape: 'flow', name: 'First', cards: ['a', 'b', 'c'] }] }).b;
  const at = (b: typeof both, id: string) => [byTitle(b, id).x, byTitle(b, id).y];
  assert.deepStrictEqual(at(both, 'c'), at(alone, 'c'), 'the first chart keeps c where it laid it');
  const [first, second, ...more] = sections(both).toSorted((p, q) =>
    p.name === 'First' ? -1 : q.name === 'First' ? 1 : 0,
  );
  assert.ok(first && second && !more.length, 'a section for each');
  assert.ok(
    ['a', 'b', 'c'].every(id => sitsIn(first, byTitle(both, id))),
    'the first holds all three of its cards, c included',
  );
  assert.ok(
    ['d', 'e'].every(id => sitsIn(second, byTitle(both, id))) && !sitsIn(second, byTitle(both, 'c')),
    'the second holds only the two it laid out',
  );
  noOverlaps(['a', 'b', 'c', 'd', 'e'].map(id => byTitle(both, id)));
});

await c.check(
  'a flow leaves room for the words on a wire, and no more than the gap it had where there are none',
  () => {
    const { b } = planned({ cards: [], tray: [], wires: [] }, leave);
    const between = (from: string, to: string) => byTitle(b, to).x - (byTitle(b, from).x + byTitle(b, from).w);
    // `viewOf` measures nine pixels a character; the box keeps 16 and the line and arrowhead 24
    assert.ok(between('Check', 'Approve') >= 'under 5 days'.length * 9 + 40, 'under 5 days shows whole');
    assert.ok(between('Check', 'Reject') >= 'over 5 days'.length * 9 + 40);
    assert.strictEqual(between('Request', 'Check'), 100, 'a wire with no words keeps the usual gap');
    assert.strictEqual(between('Approve', 'Done'), 100);
    const long = {
      ...leave,
      connect: leave.connect.map(w => (w.label === 'under 5 days' ? { ...w, label: 'x'.repeat(60) } : w)),
    };
    const wide = planned({ cards: [], tray: [], wires: [] }, long).b;
    assert.ok(
      byTitle(wide, 'Approve').x - (byTitle(wide, 'Check').x + 220) >= 60 * 9 + 40,
      'a long one gets what it needs',
    );
  },
);

c.done();
console.log('REPLY CHARTS OK');
