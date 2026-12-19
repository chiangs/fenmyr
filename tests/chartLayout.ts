// Tests with no app that layoutChart puts a flow or a tree of cards where it should: every card gets a spot and nothing
// overlaps, the wires that count run right (flow) or down (tree), a loop is left out of the count, a parent sits over its
// children, and the same input gives the same layout. Hand-made charts first, then a few hundred made from a fixed seed.
import assert from 'node:assert';
import { type Box, type Edge, layoutChart, type Shape } from '../src/shared/chartLayout.ts';
import {
  boxes,
  byId,
  CHARTS,
  type Chart,
  edges,
  FORWARD,
  GENERATED,
  known,
  layout,
  SHAPES,
  size,
  spot,
} from './support/chartCases.ts';
import { checks } from './support/checks.ts';

// the longest path from a start to each card, over the wires that do not close a loop
function ranks(chart: Chart) {
  const loops = new Set(chart.loops ?? []);
  const wires = known(chart).filter(e => !loops.has(`${e.a}>${e.b}`));
  const depth = new Map<string, number>();
  const rank = (id: string): number => {
    const seen = depth.get(id);
    if (seen !== undefined) return seen;
    const d = Math.max(-1, ...wires.filter(e => e.b === id).map(e => rank(e.a))) + 1;
    depth.set(id, d);
    return d;
  };
  for (const id of byId(chart.boxes).keys()) rank(id);
  return { depth, wires };
}

// a tree's parents: of the wires into a card that do not close a loop, the first one from the deepest card
function parents(chart: Chart) {
  const { depth, wires } = ranks(chart);
  const out = new Map<string, string>();
  for (const e of wires) {
    const now = out.get(e.b);
    if (now === undefined || (depth.get(e.a) ?? 0) > (depth.get(now) ?? 0)) out.set(e.b, e.a);
  }
  return out;
}

const MIN_GAP = 24;

// the gap between two cards, as the larger of the gaps along each axis; below 0 they overlap
function gapBetween(a: Box, p: { x: number; y: number }, b: Box, q: { x: number; y: number }) {
  return Math.max(q.x - (p.x + a.w), p.x - (q.x + b.w), q.y - (p.y + a.h), p.y - (q.y + b.h));
}

function checkAll(chart: Chart, shape: Shape) {
  const where = `${chart.name} as a ${shape}`;
  const spots = layout(chart, shape);
  const cards = [...byId(chart.boxes).values()];
  assert.deepStrictEqual([...spots.keys()].sort(), cards.map(b => b.id).sort(), `${where}: a spot for each card`);
  for (const [id, s] of spots) {
    assert.ok(Number.isInteger(s.x) && Number.isInteger(s.y), `${where}: ${id} is on whole pixels, got ${s.x},${s.y}`);
  }
  if (cards.length) {
    assert.strictEqual(Math.min(...[...spots.values()].map(s => s.x)), 0, `${where}: smallest x`);
    assert.strictEqual(Math.min(...[...spots.values()].map(s => s.y)), 0, `${where}: smallest y`);
  }
  for (const [i, a] of cards.entries()) {
    for (const b of cards.slice(i + 1)) {
      const gap = gapBetween(a, spot(spots, a.id), b, spot(spots, b.id));
      assert.ok(gap >= MIN_GAP, `${where}: ${a.id} and ${b.id} are ${gap} px apart`);
    }
  }
  assert.deepStrictEqual(layout(chart, shape), spots, `${where}: a second call gives the same spots`);
}

// each wire in `list` goes right of its first card, or down below it, wholly
function goes(chart: Chart, shape: Shape, list: Edge[]) {
  const spots = layout(chart, shape);
  for (const e of list) {
    const from = spot(spots, e.a),
      to = spot(spots, e.b);
    const a = size(chart, e.a);
    const ok = shape === 'flow' ? to.x > from.x + a.w : to.y > from.y + a.h;
    assert.ok(ok, `${chart.name}: ${e.a}>${e.b} should go ${shape === 'flow' ? 'right' : 'down'}`);
  }
}

// each parent's middle is within a pixel of the middle of its children's span
function centred(chart: Chart) {
  const spots = layout(chart, 'tree');
  const kids = new Map<string, string[]>();
  for (const [child, parent] of parents(chart)) kids.set(parent, [...(kids.get(parent) ?? []), child]);
  for (const [parent, list] of kids) {
    const p = spot(spots, parent);
    const left = Math.min(...list.map(id => spot(spots, id).x));
    const right = Math.max(...list.map(id => spot(spots, id).x + size(chart, id).w));
    const off = p.x + size(chart, parent).w / 2 - (left + right) / 2;
    assert.ok(Math.abs(off) <= 1, `${chart.name}: ${parent} is ${off} px off the middle of its children`);
  }
}

// the pairs of wires between the same two columns that cross, where one starts above the other and ends below it
function crossings(chart: Chart) {
  const spots = layout(chart, 'flow');
  const middle = (id: string) => spot(spots, id).y + size(chart, id).h / 2;
  const list = known(chart).filter(e => spot(spots, e.b).x > spot(spots, e.a).x);
  let n = 0;
  for (const [i, e] of list.entries()) {
    for (const f of list.slice(i + 1)) {
      const sameColumns = spot(spots, e.a).x === spot(spots, f.a).x && spot(spots, e.b).x === spot(spots, f.b).x;
      if (sameColumns && (middle(e.a) - middle(f.a)) * (middle(e.b) - middle(f.b)) < 0) n++;
    }
  }
  return n;
}

const c = checks();
await c.check('every card gets a spot on whole pixels, the block starts at 0 and nothing overlaps', () => {
  for (const chart of [...CHARTS, ...GENERATED]) for (const shape of SHAPES) checkAll(chart, shape);
});

await c.check('in a flow every wire that is not a loop goes right, and a loop wire goes back or level', () => {
  for (const chart of [...CHARTS, ...FORWARD]) {
    const loops = new Set(chart.loops ?? []);
    const wires = known(chart);
    goes(
      chart,
      'flow',
      wires.filter(e => !loops.has(`${e.a}>${e.b}`)),
    );
    const spots = layout(chart, 'flow');
    for (const key of loops) {
      const [a = '', b = ''] = key.split('>');
      assert.ok(spot(spots, b).x <= spot(spots, a).x, `${chart.name}: ${key} closes the loop so goes back`);
    }
  }
});

await c.check('in a tree every card is below its parent, and each parent is over the middle of its children', () => {
  for (const chart of [...CHARTS, ...FORWARD]) {
    const kept = [...parents(chart)].map(([b, a]) => ({ a, b }));
    goes(chart, 'tree', kept);
    centred(chart);
  }
});

await c.check('in a tree every wire that is not a loop goes down, whatever deeper card it leads to', () => {
  for (const chart of [...CHARTS, ...FORWARD]) goes(chart, 'tree', ranks(chart).wires);
});

await c.check('a card with two wires into it hangs from the deepest, or from the first when they are as deep', () => {
  const same = CHARTS.find(x => x.name === 'a card with two parents');
  assert.ok(same);
  const level = layout(same, 'tree');
  assert.strictEqual(spot(level, 'C').y, spot(level, 'A').y + 140 + 120, 'C is a level under A');
  assert.strictEqual(spot(level, 'B').y, spot(level, 'A').y, 'B is a root beside A, not above C');
  assert.strictEqual(spot(level, 'C').x, spot(level, 'A').x, 'A is over C');

  const deeper = CHARTS.find(x => x.name === 'a card with a second parent deeper down');
  assert.ok(deeper);
  const spots = layout(deeper, 'tree');
  const rows = ['R', 'A', 'X', 'Y', 'B'].map(id => spot(spots, id).y);
  assert.deepStrictEqual(
    rows,
    [0, 260, 520, 780, 1040],
    'B is a level under Y, the deepest card that leads to it, and not under R',
  );
  assert.strictEqual(spot(spots, 'B').x, spot(spots, 'Y').x, 'Y is over B');
});

await c.check('a loop neither throws nor puts two cards on the same spot, in a flow or a tree', () => {
  for (const chart of CHARTS.filter(x => x.loops)) {
    for (const shape of SHAPES) {
      const spots = [...layout(chart, shape).values()].map(s => `${s.x},${s.y}`);
      assert.strictEqual(new Set(spots).size, spots.length, `${chart.name} as a ${shape}: two cards share a spot`);
    }
  }
});

await c.check('a ring is cut at the wire that closes it, and a card before it still comes first', () => {
  const chart = { name: 'ring', boxes: boxes('X A B C'), edges: edges('B>C C>A A>B X>A') };
  const flow = layout(chart, 'flow');
  assert.ok(spot(flow, 'X').x < spot(flow, 'A').x, 'a start comes before the ring');
  const spots = layout(chart, 'tree');
  const rows = ['X', 'A', 'B', 'C'].map(id => spot(spots, id).y);
  assert.deepStrictEqual(rows, [0, 260, 520, 780], 'the ring hangs from X, cut at C>A');
});

await c.check('a card sits in the column after its longest path, not its shortest', () => {
  const spots = layoutChart(boxes('A B C D'), edges('A>B B>C C>D A>D'), 'flow');
  assert.deepStrictEqual(
    ['A', 'B', 'C', 'D'].map(id => spot(spots, id).x),
    [0, 340, 680, 1020],
  );
});

await c.check(
  'a flow centres a card between the cards that lead to it, and a tree sets its levels in rows, as the starters do',
  () => {
    const split = layoutChart(boxes('A B C'), edges('A>B A>C'), 'flow');
    assert.deepStrictEqual(Object.fromEntries(split), {
      A: { x: 0, y: 100 },
      B: { x: 340, y: 0 },
      C: { x: 340, y: 200 },
    });
    const mixed = layoutChart(boxes('A B:100x300 C'), edges('A>B A>C'), 'flow');
    assert.deepStrictEqual(Object.fromEntries(mixed), {
      A: { x: 0, y: 220 },
      B: { x: 410, y: 0 }, // 100 wide in a column as wide as C, so centred in it
      C: { x: 340, y: 360 },
    });
    const tree = layoutChart(boxes('R A B'), edges('R>A R>B'), 'tree');
    assert.deepStrictEqual(Object.fromEntries(tree), {
      R: { x: 140, y: 0 },
      A: { x: 0, y: 260 },
      B: { x: 280, y: 260 },
    });
  },
);

// the middle of a card, down the page
const middleOf = (chart: Chart, spots: ReturnType<typeof layout>, id: string) =>
  spot(spots, id).y + size(chart, id).h / 2;

await c.check('a chain after a split stays on one line, and a card is centred on the cards that lead to it', () => {
  const split = CHARTS.find(x => x.name === 'a chain after a split');
  assert.ok(split);
  const spots = layout(split, 'flow');
  const line = ['Y', 'T1', 'T2', 'T3', 'T4'].map(id => middleOf(split, spots, id));
  assert.deepStrictEqual([...new Set(line)], [line[0]], 'Y and the cards after it share a middle');

  const branch = CHARTS.find(x => x.name === 'a branch that splits again');
  assert.ok(branch);
  const then = layout(branch, 'flow');
  const kids = (middleOf(branch, then, 'A1') + middleOf(branch, then, 'A2')) / 2;
  assert.ok(Math.abs(kids - middleOf(branch, then, 'A')) <= 1, 'A is level with the middle of A1 and A2');

  const joins = CHARTS.find(x => x.name === 'a flow that splits and joins');
  assert.ok(joins);
  const meet = layout(joins, 'flow');
  const mean = (middleOf(joins, meet, 'B') + middleOf(joins, meet, 'C')) / 2;
  assert.ok(
    Math.abs(middleOf(joins, meet, 'E') - mean) <= 1,
    'E is level with the middle of B and C, which lead to it',
  );
});

await c.check('a card alone in its column with one wire into it shares the middle of the card it leads from', () => {
  let seen = 0;
  for (const chart of [...CHARTS, ...FORWARD]) {
    const spots = layout(chart, 'flow');
    const column = (id: string) => spot(spots, id).x + size(chart, id).w / 2;
    const { wires } = ranks(chart);
    for (const id of byId(chart.boxes).keys()) {
      const into = wires.filter(e => e.b === id);
      // the middles of a column's cards are within a pixel of each other, since each is on whole pixels
      const alone = [...byId(chart.boxes).keys()].filter(o => Math.abs(column(o) - column(id)) <= 1).length === 1;
      const passed = known(chart).some(
        e => Math.min(column(e.a), column(e.b)) + 1 < column(id) && column(id) < Math.max(column(e.a), column(e.b)) - 1,
      );
      const looped = (chart.loops ?? []).some(key => key.split('>').includes(id));
      const only = into[0];
      if (into.length !== 1 || !only || !alone || passed || looped) continue;
      seen++;
      const off = middleOf(chart, spots, id) - middleOf(chart, spots, only.a);
      assert.ok(Math.abs(off) <= 1, `${chart.name}: ${id} is ${off} px off ${only.a}, the one card that leads to it`);
    }
  }
  assert.ok(seen > 50, `only ${seen} cards were alone in a column`);
});

await c.check('a column is ordered by the wires into it, then by the wires out of it, to cut crossings', () => {
  // without the sweep over the wires into a column, or without the one back over the wires out of it, a wire crosses
  const intoColumn = { name: 'wires into a column', boxes: boxes('A B C D E'), edges: edges('A>B A>E C>D') };
  assert.strictEqual(crossings(intoColumn), 0);
  const outOfColumn = { name: 'wires out of a column', boxes: boxes('A B C D E'), edges: edges('D>E A>E B>C') };
  assert.strictEqual(crossings(outOfColumn), 0);
  const spots = layout(outOfColumn, 'flow');
  assert.ok(spot(spots, 'B').y < spot(spots, 'A').y, 'B goes above A, so B>C stays clear of A>E');
});

await c.check('cards no wire joins sit in a row under the chart after a gap, and with no wires in one row', () => {
  const spots = layoutChart(boxes('A B C D E:100x300'), edges('A>B'), 'flow');
  assert.deepStrictEqual(Object.fromEntries(spots), {
    A: { x: 0, y: 0 },
    B: { x: 340, y: 0 },
    C: { x: 0, y: 260 },
    D: { x: 280, y: 260 },
    E: { x: 0, y: 440 }, // 100 wide would run past the chart's 580, so it starts the next row
  });
  const row = layoutChart(boxes('A B:100x300 C D'), [], 'tree');
  assert.deepStrictEqual(Object.fromEntries(row), {
    A: { x: 0, y: 0 },
    B: { x: 280, y: 0 },
    C: { x: 420, y: 0 },
    D: { x: 700, y: 0 },
  });
});

await c.check('cards no wire joins wrap at the chart’s width, or after 4 cards when there is no chart', () => {
  const six = layoutChart(boxes('A B:100x300 C D E F'), [], 'flow');
  assert.deepStrictEqual(Object.fromEntries(six), {
    A: { x: 0, y: 0 },
    B: { x: 280, y: 0 },
    C: { x: 420, y: 0 },
    D: { x: 700, y: 0 },
    E: { x: 0, y: 340 }, // under the tallest card of the row above, 300 high, and a gap
    F: { x: 280, y: 340 },
  });
  const list = `A B ${Array.from({ length: 20 }, (_, i) => `L${i}`).join(' ')}`;
  const chart = { name: 'twenty loose cards beside a chart', boxes: boxes(list), edges: edges('A>B') };
  for (const shape of SHAPES) {
    const spots = layout(chart, shape);
    const right = Math.max(...['A', 'B'].map(id => spot(spots, id).x + size(chart, id).w));
    for (const [id, s] of spots) {
      if (!id.startsWith('L') || s.x === 0) continue;
      assert.ok(
        s.x + size(chart, id).w <= right,
        `as a ${shape}: ${id} runs past the chart, to ${s.x + size(chart, id).w}`,
      );
    }
  }
});

await c.check('a wire to a card that is not there, from a card to itself or given twice changes nothing', () => {
  const plain = boxes('A B C');
  for (const shape of SHAPES) {
    const clean = layoutChart(plain, edges('A>B B>C'), shape);
    const noisy = layoutChart(plain, edges('A>B A>Ghost B>B Ghost>C A>B B>C C>C'), shape);
    assert.deepStrictEqual(noisy, clean, `as a ${shape}`);
  }
});

await c.check('a second card with the same id is ignored', () => {
  const spots = layoutChart([...boxes('A B'), { id: 'A', w: 999, h: 999 }], edges('A>B'), 'flow');
  assert.deepStrictEqual(Object.fromEntries(spots), { A: { x: 0, y: 0 }, B: { x: 340, y: 0 } });
});

await c.check('a size that is no number counts as none, so every spot is still a number', () => {
  for (const shape of SHAPES) {
    const spots = layoutChart([{ id: 'A', w: Number.NaN, h: -5 }, ...boxes('B C')], edges('A>B A>C'), shape);
    for (const s of spots.values()) assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), `as a ${shape}`);
  }
});

await c.check('a long chain neither overflows the stack nor takes long', () => {
  const ids = Array.from({ length: 3000 }, (_, i) => `n${i}`);
  const list = ids.map(id => ({ id, w: 240, h: 140 }));
  const wires = ids.slice(1).map((b, i) => ({ a: ids[i] ?? '', b }));
  for (const shape of SHAPES) {
    const t = Date.now();
    const spots = layoutChart(list, wires, shape);
    assert.strictEqual(spots.size, ids.length);
    assert.ok(Date.now() - t < 5000, `${shape} took ${Date.now() - t} ms`);
  }
});

c.done();
