// Where a chart of cards already on the board goes, and what frames it (#464): it stays where its cards were unless it, with
// the room round it, would run into another card, and then goes to the nearest empty spot; a chart drawn again keeps the
// section it has, resized for the new layout and renamed when she names it, unless that section holds more than the chart.
// In Node: the plan works on a copy of the board's lists. tests/replyCharts.ts has the layout, tests/replyChartsApply.ts
// process boards, plans and Undo.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { sitsIn } from '../src/shared/processSeed.ts';
import {
  apart,
  byTitle,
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

await c.check('a card the person added beside a framed chart joins it in the section it has, not a second one', () => {
  const first = planned({ cards: [], tray: [], wires: [] }, leave).b;
  const ids = steps.map(s => byTitle(first, s.title).id);
  const [was] = sections(first);
  assert.ok(was);
  // their own note, well below the section, wired on from the last step
  const board = { ...first, cards: [...first.cards, note('mine', was.x, was.y + was.h + 400)] };
  board.wires = [...first.wires, wire('w-mine', byTitle(first, 'Done').id, 'mine')];
  for (const name of [undefined, 'Leave request']) {
    const { b } = planned(board, { charts: [{ shape: 'flow', ...(name ? { name } : {}), cards: [...ids, 'mine'] }] });
    const [section, ...more] = sections(b);
    assert.ok(section && !more.length, `${name ?? 'unnamed'}: still one section, not a second`);
    assert.strictEqual(section.id, was.id, 'the one it had');
    assert.ok(
      [...steps.map(s => s.title), 'mine'].every(t => sitsIn(section, byTitle(b, t))),
      'it holds every card of the chart, theirs too',
    );
  }
});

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

await c.check(
  'cards scattered across and down far more than the chart go on the middle of where they were, not their corner',
  () => {
    const ids = ['f1', 'f2', 'f3'];
    const board = {
      cards: [note('f1', -5000, 3000), note('f2', 4000, -2000), note('f3', 0, 0)],
      tray: [],
      wires: [wire('w1', 'f1', 'f2'), wire('w2', 'f2', 'f3')],
    };
    const middle = (cs: readonly Card[]) => {
      const x = Math.min(...cs.map(m => m.x)),
        y = Math.min(...cs.map(m => m.y));
      return [x + (Math.max(...cs.map(m => m.x + m.w)) - x) / 2, y + (Math.max(...cs.map(m => m.y + m.h)) - y) / 2];
    };
    const { b } = planned(board, { charts: [{ shape: 'flow', cards: ids }] });
    const [mx = NaN, my = NaN] = middle(board.cards),
      [nx = NaN, ny = NaN] = middle(ids.map(i => byTitle(b, i)));
    assert.ok(
      Math.abs(nx - mx) <= 1 && Math.abs(ny - my) <= 1,
      `the chart is centred on ${mx},${my}, where its cards were spread, and not on ${nx},${ny}`,
    );
    noOverlaps(ids.map(i => byTitle(b, i)));
    // cards that sat close together, or far apart in one direction only, have their top left among them, so the chart stays
    for (const cards of [
      [note('f1', 0, 0), note('f2', 300, 100), note('f3', 600, 0)],
      [note('f1', 0, 0), note('f2', 4000, 100), note('f3', 8000, 0)],
    ]) {
      const kept = planned({ ...board, cards }, { charts: [{ shape: 'flow', cards: ids }] }).b;
      assert.deepStrictEqual([byTitle(kept, 'f1').x, byTitle(kept, 'f1').y], [0, 0], 'the chart keeps its top left');
    }
  },
);

c.done();
console.log('REPLY CHARTS FRAME OK');
