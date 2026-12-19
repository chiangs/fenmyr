// Tests with no app that layoutChart puts a flow or a tree of cards where it should: every card gets a spot and nothing
// overlaps, the wires that count run right (flow) or down (tree), a loop is left out of the count, a parent sits over its
// children, and the same input gives the same layout. Hand-made charts first, then a few hundred made from a fixed seed.
import assert from 'node:assert';
import { type Box, type Edge, layoutChart, type Shape } from '../src/shared/chartLayout.ts';
import { checks } from './support/checks.ts';

type Spots = ReturnType<typeof layoutChart>;
type Chart = {
  name: string;
  boxes: Box[];
  edges: Edge[];
  // the wires a flow leaves out of its count because they close a loop, as 'A>B'
  loops?: string[];
  // the cards a tree has no parent for although a wire leads into them, because their wires ran in a ring
  cuts?: string[];
};

// 'A B:300x80': a card by its id, 240 wide and 140 high unless it says otherwise
const boxes = (spec: string): Box[] =>
  spec
    .split(' ')
    .filter(Boolean)
    .map(t => {
      const [id = '', dims] = t.split(':');
      const [w = '240', h = '140'] = dims ? dims.split('x') : [];
      return { id, w: Number(w), h: Number(h) };
    });
// 'A>B B>C': a wire from A to B, then one from B to C
const edges = (spec: string): Edge[] =>
  spec
    .split(' ')
    .filter(Boolean)
    .map(t => {
      const [a = '', b = ''] = t.split('>');
      return { a, b };
    });

const chart = (name: string, b: string, e: string, extra: Pick<Chart, 'loops' | 'cuts'> = {}): Chart => ({
  name,
  boxes: boxes(b),
  edges: edges(e),
  ...extra,
});
const MIXED = 'A:300x80 B:120x200 C:200x60 D:90x90 E:400x120 F:50x300 G:240x140';

const CHARTS: Chart[] = [
  chart('a straight flow', 'A B C D', 'A>B B>C C>D'),
  chart('a flow that splits and joins', 'A B C D E F', 'A>B A>C A>D B>E C>E D>F E>F'),
  chart(
    'the Flow chart starter, with its try again wire',
    'Start Open Tap Photo Signal End Wait',
    'Start>Open Open>Tap Tap>Photo Photo>Signal Tap>Signal Signal>End Signal>Wait Wait>Tap',
    { loops: ['Wait>Tap'] },
  ),
  chart('a loop with a step before it', 'A B C D', 'A>B B>C C>B C>D', { loops: ['C>B'] }),
  chart('a ring no card leads into', 'A B C', 'A>B B>C C>A', { loops: ['C>A'], cuts: ['A'] }),
  chart('two cards that lead to each other', 'A B', 'A>B B>A', { loops: ['B>A'], cuts: ['A'] }),
  chart('a ring apart from a chain that starts', 'P Q R S', 'P>Q R>S S>R', { loops: ['S>R'], cuts: ['R'] }),
  chart('a ring with a tail, the tail first in the input', 'C A B', 'A>B B>A A>C', { loops: ['B>A'], cuts: ['A'] }),
  chart(
    'a tree of depth 3 with uneven branches',
    'Root L M R L1 L2 L3 L1a M1 R1 R2 R2a R2b R2c',
    'Root>L Root>M Root>R L>L1 L>L2 L>L3 L1>L1a M>M1 R>R1 R>R2 R2>R2a R2>R2b R2>R2c',
  ),
  chart('two roots', 'R1 A B R2 C D E', 'R1>A R1>B R2>C R2>D R2>E'),
  chart('mixed sizes in a tree', MIXED, 'A>B A>C A>D B>E B>F C>G'),
  chart('mixed sizes in a flow', MIXED, 'A>B A>C A>D B>E B>F C>G D>G'),
  chart('a card with two parents', 'A B C D', 'A>C B>C C>D'),
  chart('a single card', 'A', ''),
  chart('no cards', '', ''),
  chart('wires to missing cards and from a card to itself', 'A B C', 'A>B B>B A>Ghost Ghost>C B>C'),
  chart('a wire given twice', 'A B C', 'A>B A>B B>C'),
  chart('cards no wire joins, beside a chart', 'A B C D E', 'A>B B>C'),
  chart('no wires at all', 'A B:100x300 C D', ''),
  chart('only a wire to a missing card', 'A B', 'A>Ghost'),
  { ...chart('a card of no size', 'B C', 'A>B A>C'), boxes: [{ id: 'A', w: 0, h: 0 }, ...boxes('B C')] },
];

// the same random numbers on every run, since a test that changes with the day cannot be repeated
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// `ring`: wires may run backwards, make loops, name a card that is not there or run from a card to itself
function generated(count: number, ring: boolean): Chart[] {
  const next = random(ring ? 7 : 11);
  const below = (n: number) => Math.floor(next() * n);
  return Array.from({ length: count }, (_, i) => {
    const ids = Array.from({ length: 1 + below(14) }, (_, k) => `c${k}`);
    const cards = ids.map(id => ({ id, w: 60 + below(260), h: 40 + below(220) }));
    const wires = Array.from({ length: below(ids.length * 2 + 1) }, () => {
      const a = below(ids.length),
        b = below(ids.length);
      if (ring) return { a: `c${a}`, b: next() < 0.05 ? 'ghost' : `c${b}` };
      return { a: `c${Math.min(a, b)}`, b: `c${Math.max(a, b)}` };
    });
    return { name: `${ring ? 'ring' : 'forward'} chart ${i}`, boxes: cards, edges: wires };
  });
}

const SHAPES: Shape[] = ['flow', 'tree'];
const MIN_GAP = 24;

function spot(spots: Spots, id: string) {
  const s = spots.get(id);
  assert.ok(s, `no spot for ${id}`);
  return s;
}

// the cards by id, a repeated id keeping its first card
function byId(list: Box[]) {
  const out = new Map<string, Box>();
  for (const b of list) if (!out.has(b.id)) out.set(b.id, b);
  return out;
}

// the wires that join two different cards that are there, each pair once
function known(chart: Chart) {
  const cards = byId(chart.boxes);
  const seen = new Set<string>();
  return chart.edges.filter(e => {
    const key = `${e.a}>${e.b}`;
    if (e.a === e.b || !cards.has(e.a) || !cards.has(e.b) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function size(chart: Chart, id: string) {
  const b = byId(chart.boxes).get(id);
  assert.ok(b, `no card ${id}`);
  return b;
}

// a tree's parents as the brief gives them: the first wire into a card, bar the cards a ring was cut at
function parents(chart: Chart) {
  const out = new Map<string, string>();
  for (const e of known(chart)) if (!out.has(e.b) && !chart.cuts?.includes(e.b)) out.set(e.b, e.a);
  return out;
}

function layout(chart: Chart, shape: Shape) {
  return layoutChart(chart.boxes, chart.edges, shape);
}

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
const GENERATED = [...generated(150, false), ...generated(150, true)];
const FORWARD = GENERATED.filter(g => g.name.startsWith('forward'));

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

await c.check('a card with two wires into it hangs from the first and no other wire moves the tree', () => {
  const chart = CHARTS.find(x => x.name === 'a card with two parents');
  assert.ok(chart);
  const spots = layout(chart, 'tree');
  assert.strictEqual(spot(spots, 'C').y, spot(spots, 'A').y + 140 + 120, 'C is a level under A');
  assert.strictEqual(spot(spots, 'B').y, spot(spots, 'A').y, 'B is a root beside A, not above C');
  assert.strictEqual(spot(spots, 'C').x, spot(spots, 'A').x, 'A is over C');
});

await c.check('a loop neither throws nor puts two cards on the same spot, in a flow or a tree', () => {
  for (const chart of CHARTS.filter(x => x.loops)) {
    for (const shape of SHAPES) {
      const spots = [...layout(chart, shape).values()].map(s => `${s.x},${s.y}`);
      assert.strictEqual(new Set(spots).size, spots.length, `${chart.name} as a ${shape}: two cards share a spot`);
    }
  }
});

await c.check(
  'a ring is cut open at its first card in the input, and a card before it still comes first in a flow',
  () => {
    const chart = { name: 'ring', boxes: boxes('X A B C'), edges: edges('B>C C>A A>B X>A') };
    const flow = layout(chart, 'flow');
    assert.ok(spot(flow, 'X').x < spot(flow, 'A').x, 'a start comes before the ring');
    const spots = layout(chart, 'tree');
    assert.ok(spot(spots, 'B').y > spot(spots, 'A').y, 'cut at A, which is first in the input after X');
  },
);

await c.check('a card sits in the column after its longest path, not its shortest', () => {
  const spots = layoutChart(boxes('A B C D'), edges('A>B B>C C>D A>D'), 'flow');
  assert.deepStrictEqual(
    ['A', 'B', 'C', 'D'].map(id => spot(spots, id).x),
    [0, 340, 680, 1020],
  );
});

await c.check(
  'a flow stacks its columns on one centre line, and a tree sets its levels in rows, as the starters do',
  () => {
    const split = layoutChart(boxes('A B C'), edges('A>B A>C'), 'flow');
    assert.deepStrictEqual(Object.fromEntries(split), {
      A: { x: 0, y: 100 },
      B: { x: 340, y: 0 },
      C: { x: 340, y: 200 },
    });
    const mixed = layoutChart(boxes('A B:100x300 C'), edges('A>B A>C'), 'flow');
    assert.deepStrictEqual(Object.fromEntries(mixed), {
      A: { x: 0, y: 180 },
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
    E: { x: 560, y: 260 },
  });
  const row = layoutChart(boxes('A B:100x300 C'), [], 'tree');
  assert.deepStrictEqual(Object.fromEntries(row), { A: { x: 0, y: 0 }, B: { x: 280, y: 0 }, C: { x: 420, y: 0 } });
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
