// What a chart does to the board around it (#464): on a process board a section is a person, so the name goes in a Big title
// above the chart and a step in a lane stays in it; a chart that names no known card does nothing; the card being typed in
// stays; its cards and section count toward a plan; and one Undo takes it all back. tests/replyCharts.ts has the layout.
import './support/nodePage.ts';
import assert from 'node:assert';
import { asksFirst, weigh } from '../src/shared/askFirst.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import { planDo, planUndo } from '../src/shared/replyUndo.ts';
import { namedIn } from '../src/web/myra/plan.ts';
import {
  apart,
  byTitle,
  keys,
  type Lists,
  lane,
  leave,
  noOverlaps,
  note,
  planned,
  sections,
  steps,
  wire,
} from './support/chartPlan.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('on a process board no section is made, and the name is a Big title above the chart', () => {
  const { b } = planned({ cards: [], tray: [], wires: [] }, leave, { process: true });
  assert.deepStrictEqual(sections(b), [], 'a section there reads as a person');
  const titles = b.cards.filter(x => x.type === 'bigTitle');
  assert.strictEqual(titles.length, 1);
  const [title] = titles;
  const mine = keys.map((_, i) => byTitle(b, steps[i]?.title ?? ''));
  assert.strictEqual(title?.type === 'bigTitle' ? title.text : '', 'Leave request');
  assert.ok(title && title.y + title.h <= Math.min(...mine.map(m => m.y)), 'above the chart');
  assert.strictEqual(title?.x, Math.min(...mine.map(m => m.x)), 'level with its left edge');
  noOverlaps([...mine, ...(title ? [title] : [])]);
  assert.strictEqual(
    sections(planned({ cards: [], tray: [], wires: [] }, leave).b).length,
    1,
    'on another board it is a section',
  );
});

await c.check('on a process board the Big title above a chart counts as part of it when finding room', () => {
  const board = {
    cards: [note('a', 0, 0), note('b', 320, 0), note('above', 0, -150)],
    tray: [],
    wires: [wire('w', 'a', 'b')],
  };
  const { b } = planned(board, { charts: [{ shape: 'flow', name: 'Review', cards: ['a', 'b'] }] }, { process: true });
  const title = b.cards.find(x => x.type === 'bigTitle');
  assert.ok(title, 'the name is a Big title');
  const others = b.cards.filter(x => x !== title);
  assert.ok(
    others.every(o => apart(title, o)),
    'clear of every card, the one above included',
  );
  assert.ok(
    byTitle(b, 'a').y !== 0 || byTitle(b, 'a').x !== 0,
    'so the chart moved, since the title would have run into the card above',
  );
});

await c.check('on a process board a chart drawn again keeps its Big title, moved above it, and adds none', () => {
  const first = planned({ cards: [], tray: [], wires: [] }, leave, { process: true }).b;
  const ids = steps.map(s => byTitle(first, s.title).id);
  const grow = (name: string) => ({
    add: [{ type: 'note', title: 'Archive', key: 'arc' }],
    connect: [[byTitle(first, 'Done').id, 'arc']],
    charts: [{ shape: 'flow', name, cards: [...ids, 'arc'] }],
  });
  const [was] = first.cards.filter(x => x.type === 'bigTitle');
  assert.ok(was);
  for (const name of ['Leave request', 'leave REQUEST']) {
    const { b } = planned(first, grow(name), { process: true });
    const titles = b.cards.filter(x => x.type === 'bigTitle');
    assert.strictEqual(titles.length, 1, `${name}: the title it has is the only one`);
    assert.strictEqual(titles[0]?.id, was.id);
    const mine = [...steps.map(s => s.title), 'Archive'].map(t => byTitle(b, t));
    assert.strictEqual(titles[0]?.x, Math.min(...mine.map(m => m.x)), 'level with the chart');
    assert.strictEqual(
      (titles[0]?.y ?? 0) + 100,
      Math.min(...mine.map(m => m.y)),
      'the distance above it it always keeps',
    );
  }
  const other = planned(first, grow('Another chart'), { process: true }).b;
  assert.strictEqual(other.cards.filter(x => x.type === 'bigTitle').length, 2, 'a name it has no title for is added');
});

await c.check('on a process board a step in a lane stays where it is', () => {
  const board = {
    cards: [lane('Finance', 1000, 0, 400, 300), note('paid', 1050, 100), note('claim', 100, 500)],
    tray: [],
    wires: [wire('w1', 'claim', 'paid')],
  };
  const reply = {
    add: [{ type: 'note', title: 'Receipt', key: 'r' }],
    connect: [['r', 'claim']],
    charts: [{ shape: 'flow', cards: ['r', 'claim', 'paid'] }],
  };
  const { b } = planned(board, reply, { process: true });
  assert.deepStrictEqual([byTitle(b, 'paid').x, byTitle(b, 'paid').y], [1050, 100], 'the step in the lane stays in it');
  assert.ok(byTitle(b, 'Receipt').x < byTitle(b, 'claim').x, 'the rest is laid out');
  const away = planned(board, reply).b;
  assert.notDeepStrictEqual(
    [byTitle(away, 'paid').x, byTitle(away, 'paid').y],
    [1050, 100],
    'on another board it moves',
  );
});

await c.check('a chart that names no known card does nothing, and an unknown card drops alone', () => {
  const board = { cards: [note('x', 10, 20), note('y', 700, 30)], tray: [], wires: [wire('w', 'x', 'y')] };
  const was = JSON.stringify(board);
  const ghost = (cards: string[]) => planned(board, { charts: [{ shape: 'flow', name: 'Ghost', cards }] }).b;
  for (const cards of [['nope', 'nada'], ['x', 'nope'], ['x'], [], ['x', 'x']])
    assert.strictEqual(
      JSON.stringify(ghost(cards)),
      was,
      `${JSON.stringify(cards)} changes nothing, and makes no section`,
    );
  const b = ghost(['x', 'nope', 'y']);
  assert.strictEqual(sections(b).length, 1, 'the two it knows are a chart');
  assert.ok(byTitle(b, 'y').x > byTitle(b, 'x').x);
});

await c.check('the card being typed in is left where it is', () => {
  const board = {
    cards: [note('a', 400, 300), note('b', 900, 120), note('c', 150, 640)],
    tray: [],
    wires: [wire('w1', 'a', 'b'), wire('w2', 'b', 'c')],
  };
  const { b } = planned(board, { charts: [{ shape: 'flow', cards: ['a', 'b', 'c'] }] }, { editing: 'b' });
  assert.deepStrictEqual([byTitle(b, 'b').x, byTitle(b, 'b').y], [900, 120]);
  assert.notDeepStrictEqual([byTitle(b, 'a').x, byTitle(b, 'a').y], [400, 300], 'the others are laid out');
});

await c.check('the cards a chart moves count toward a plan, and so does its section', () => {
  const asks = (board: Lists, json: unknown) => {
    const plan = planned(board, json),
      record = recordOf(listsOf(board), plan.b),
      set = changeSet(record, { named: namedIn(plan.reply), skipped: [] });
    return { cards: weigh(record, set).cards, asks: asksFirst(weigh(record, set)) };
  };
  const row = (n: number): Lists => ({
    cards: Array.from({ length: n }, (_, i) => note(`n${i}`, 1000 - i * 90, i * 37)),
    tray: [],
    wires: Array.from({ length: n - 1 }, (_, i) => wire(`w${i}`, `n${i}`, `n${i + 1}`)),
  });
  const chart = (n: number, name?: string) => ({
    charts: [{ shape: 'flow', ...(name ? { name } : {}), cards: Array.from({ length: n }, (_, i) => `n${i}`) }],
  });
  assert.deepStrictEqual(asks(row(10), chart(10)), { cards: 10, asks: false }, 'ten moved cards go ahead');
  assert.deepStrictEqual(asks(row(11), chart(11)), { cards: 11, asks: true }, 'eleven moved cards wait as a plan');
  assert.deepStrictEqual(
    asks(row(10), chart(10, 'Ten')),
    { cards: 11, asks: true },
    'ten and the section it is framed with',
  );
  const fresh = (n: number) => ({
    add: Array.from({ length: n }, (_, i) => ({ type: 'note', title: `s${i}`, key: `s${i}` })),
    connect: Array.from({ length: n - 1 }, (_, i) => [`s${i}`, `s${i + 1}`]),
    charts: [{ shape: 'flow', cards: Array.from({ length: n }, (_, i) => `s${i}`) }],
  });
  assert.strictEqual(asks({ cards: [], tray: [], wires: [] }, fresh(11)).asks, true, 'eleven new cards wait as a plan');
});

await c.check('one Undo takes the cards, the section, the moves and the wires back, and Do it lands them again', () => {
  const board: Lists = {
    cards: [note('a', 400, 300), note('d', 700, 500), note('x')],
    tray: [],
    wires: [wire('w1', 'a', 'd')],
  };
  const plan = planned(board, {
    add: [
      { type: 'note', title: 'N1', key: 'n1' },
      { type: 'note', title: 'N2', key: 'n2' },
      { type: 'note', title: 'N3', key: 'n3' },
    ],
    connect: [
      { a: 'd', b: 'n1', kind: 'flow' },
      { a: 'n1', b: 'n2', kind: 'flow' },
      { a: 'n1', b: 'n3', kind: 'flow' },
    ],
    charts: [{ shape: 'flow', name: 'Steps', cards: ['a', 'd', 'n1', 'n2', 'n3'] }],
  });
  const record = recordOf(listsOf(board), plan.b);
  assert.strictEqual(record.cards.length, 6, 'two moved, three new and the section');
  assert.strictEqual(record.wires.length, 3);
  const done = planDo(record, board, new Set());
  assert.strictEqual(done.lists.cards.length, 7);
  assert.deepStrictEqual(
    done.lists.cards.map(k => [k.x, k.y]).toSorted(),
    plan.b.cards.map(k => [k.x, k.y]).toSorted(),
  );
  const back = planUndo(record, done.lists, new Set());
  assert.deepStrictEqual(back.lists.cards, board.cards, 'the board is as it was, down to where each card sat');
  assert.deepStrictEqual(back.lists.wires, board.wires);
  assert.deepStrictEqual(back.skipped, []);
});

await c.check(
  'a tidy clears the curve, pins and bar of a wire between cards it moves, keeps the rest, and Undo restores it',
  () => {
    const pin = { u: 0.5, v: 1 };
    const board: Lists = {
      cards: [note('a', 0, 0), note('b', 0, 400), note('c', 400, 800), note('out', 3000, 3000)],
      tray: [],
      wires: [
        wire('bent', 'a', 'b', { kind: 'flow', arrow: true, bend: 160 }),
        wire('pinned', 'b', 'c', {
          kind: 'flow',
          arrow: true,
          pa: pin,
          pb: { u: 0.5, v: 0 },
          label: 'cover',
          dash: true,
        }),
        wire('turned', 'a', 'c', { kind: 'hierarchy', angled: true, turn: 0.9 }),
        wire('outside', 'b', 'out', { bend: 90, pa: pin }),
      ],
    };
    const plan = planned(board, { charts: [{ shape: 'flow', cards: ['a', 'b', 'c'] }] });
    const wireOf = (id: string) => plan.b.wires.find(w => w.id === id);
    assert.deepStrictEqual(wireOf('bent'), wire('bent', 'a', 'b', { kind: 'flow', arrow: true }));
    assert.deepStrictEqual(
      wireOf('pinned'),
      wire('pinned', 'b', 'c', { kind: 'flow', arrow: true, label: 'cover', dash: true }),
      'its words, dash, kind and arrowhead stay',
    );
    assert.deepStrictEqual(wireOf('turned'), wire('turned', 'a', 'c', { kind: 'hierarchy', angled: true }));
    assert.deepStrictEqual(wireOf('outside'), board.wires[3], 'a wire to a card that did not move is as it was');
    const record = recordOf(listsOf(board), plan.b);
    assert.strictEqual(record.wires.length, 3, 'the three wires it changed are in the record');
    const back = planUndo(record, planDo(record, board, new Set()).lists, new Set());
    assert.deepStrictEqual(back.lists.wires, board.wires, 'Undo puts the shapes back');
  },
);

c.done();
console.log('REPLY CHARTS APPLY OK');
