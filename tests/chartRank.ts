// Tests with no app of what a flow chart and the shapes built on it share: rank() gives each card its column, with a wire
// that closes a loop left out, and order() sorts a column's cards to cut crossings.
import assert from 'node:assert';
import { type Node, order, rank } from '../src/shared/chartRank.ts';
import { boxes, byId, CHARTS, type Chart, edges, FORWARD, GENERATED, known } from './support/chartCases.ts';
import { checks } from './support/checks.ts';

type Built = { nodes: Node[]; at: (id: string) => Node };

// the cards of a chart joined by its wires, as layoutChart reads them: a wire to a card that is not there, from a card
// to itself or given twice is left out
function build(chart: Chart): Built {
  const made = new Map<string, Node>();
  for (const b of byId(chart.boxes).values()) made.set(b.id, { id: b.id, w: b.w, h: b.h, to: [], from: [] });
  const at = (id: string) => {
    const n = made.get(id);
    assert.ok(n, `no card ${id}`);
    return n;
  };
  for (const e of known(chart)) {
    at(e.a).to.push(at(e.b));
    at(e.b).from.push(at(e.a));
  }
  return { nodes: [...made.values()], at };
}

function spec(cards: string, wires: string): Built {
  return build({ name: `${cards} / ${wires}`, boxes: boxes(cards), edges: edges(wires) });
}

const ids = (list: Node[] | undefined) => (list ?? []).map(n => n.id);

// the pairs of wires between two next-door columns that cross: one starts above the other and ends below it
function crossing(columns: Node[][]) {
  let n = 0;
  columns.slice(0, -1).forEach((column, i) => {
    const wires = column.flatMap((a, p) =>
      (columns[i + 1] ?? []).flatMap((b, q) => (a.to.includes(b) ? [[p, q]] : [])),
    );
    for (const [k, w] of wires.entries()) {
      for (const v of wires.slice(k + 1)) if (((w[0] ?? 0) - (v[0] ?? 0)) * ((w[1] ?? 0) - (v[1] ?? 0)) < 0) n++;
    }
  });
  return n;
}

const c = checks();

await c.check('a card is ranked by its longest path from a start, not its shortest', () => {
  const { nodes, at } = spec('A B C D', 'A>B B>C C>D A>D');
  const { rank: depth } = rank(nodes);
  assert.deepStrictEqual(
    ['A', 'B', 'C', 'D'].map(id => depth.get(at(id))),
    [0, 1, 2, 3],
  );
});

await c.check('a wire that closes a loop is left out of the ranks and the neighbours, and listed', () => {
  const { nodes, at } = spec('A B C D', 'A>B B>C C>B C>D');
  const { rank: depth, ahead, behind, loops } = rank(nodes);
  assert.deepStrictEqual(
    ['A', 'B', 'C', 'D'].map(id => depth.get(at(id))),
    [0, 1, 2, 3],
  );
  assert.deepStrictEqual(
    loops.map(([a, b]) => `${a.id}>${b.id}`),
    ['C>B'],
  );
  assert.deepStrictEqual(ids(ahead.get(at('C'))), ['D'], 'C leads only to D');
  assert.deepStrictEqual(ids(behind.get(at('B'))), ['A'], 'only A leads into B');
});

await c.check(
  'a ring is walked from the card nothing leads into, or from the first card when every card has a wire in',
  () => {
    const start = spec('X A B C', 'B>C C>A A>B X>A');
    const first = rank(start.nodes);
    assert.deepStrictEqual(
      ['X', 'A', 'B', 'C'].map(id => first.rank.get(start.at(id))),
      [0, 1, 2, 3],
    );
    assert.deepStrictEqual(
      first.loops.map(([a, b]) => `${a.id}>${b.id}`),
      ['C>A'],
    );
    // the first card is in the ring, so walking from it would make A>B the loop instead
    const behind = spec('B A X', 'A>B B>A X>A');
    assert.deepStrictEqual(
      rank(behind.nodes).loops.map(([a, b]) => `${a.id}>${b.id}`),
      ['B>A'],
    );
    const ring = spec('A B C', 'A>B B>C C>A');
    assert.deepStrictEqual(
      rank(ring.nodes).loops.map(([a, b]) => `${a.id}>${b.id}`),
      ['C>A'],
    );
  },
);

await c.check(
  'the neighbours are in wire order, and every kept wire goes to a higher rank and a loop to a lower',
  () => {
    for (const chart of [...CHARTS, ...GENERATED]) {
      const { nodes } = build(chart);
      if (!nodes.length) continue;
      const { rank: depth, ahead, behind, loops } = rank(nodes);
      const looped = new Set(loops.map(([a, b]) => `${a.id}>${b.id}`));
      const level = (n: Node) => depth.get(n) ?? -1;
      for (const n of nodes) {
        const wires = n.to.filter(m => !looped.has(`${n.id}>${m.id}`));
        assert.deepStrictEqual(ids(ahead.get(n)), ids(wires), `${chart.name}: ${n.id} leads to`);
        for (const m of wires) assert.ok(level(m) > level(n), `${chart.name}: ${n.id}>${m.id} goes to a higher rank`);
        assert.deepStrictEqual(
          ids(behind.get(n)),
          ids(n.from.filter(m => !looped.has(`${m.id}>${n.id}`))),
          `${chart.name}: ${n.id} comes from`,
        );
      }
      for (const [a, b] of loops) assert.ok(level(b) < level(a), `${chart.name}: ${a.id}>${b.id} goes to a lower rank`);
    }
  },
);

await c.check('a forward chart has no loops, and a card with no wire in is on rank 0 and no other is', () => {
  for (const chart of FORWARD) {
    const { nodes } = build(chart);
    if (!nodes.length) continue;
    const { rank: depth, loops } = rank(nodes);
    assert.strictEqual(loops.length, 0, `${chart.name}: no loops`);
    for (const n of nodes) assert.strictEqual(depth.get(n) === 0, !n.from.length, `${chart.name}: ${n.id}`);
  }
});

await c.check('order sorts a column by the cards that lead into it, then by the cards it leads to', () => {
  const into = spec('A B C D E', 'A>B A>E C>D');
  const a = rank(into.nodes);
  const columns = [into.nodes.filter(n => !n.from.length), into.nodes.filter(n => n.from.length)];
  order(columns, a.ahead, a.behind, 60);
  assert.strictEqual(crossing(columns), 0, 'wires into a column');

  const out = spec('A B C D E', 'D>E A>E B>C');
  const b = rank(out.nodes);
  const two = [out.nodes.filter(n => !n.from.length), out.nodes.filter(n => n.from.length)];
  order(two, b.ahead, b.behind, 60);
  assert.strictEqual(crossing(two), 0, 'wires out of a column');
  assert.ok(ids(two[0]).indexOf('B') < ids(two[0]).indexOf('A'), 'B goes above A, so B>C stays clear of A>E');
});

await c.check('order keeps a card with no wire on the far side where it stands among those that have one', () => {
  // A leads to C, so it sorts by C's middle; B and D lead nowhere and sort by where they stand, B above and D below
  const { nodes, at } = spec('A:240x90 B:240x60 C:240x90 D:240x140', 'A>C');
  const { ahead, behind } = rank(nodes);
  const columns = [nodes.filter(n => !n.from.length), [at('C')]];
  order(columns, ahead, behind, 60);
  assert.deepStrictEqual(columns.map(ids), [['B', 'A', 'D'], ['C']]);
});

await c.check(
  'order with a group keeps every card in its group, in the order the groups stand, and sorts within each',
  () => {
    // A and C are in the first group and B in the second, in one column; X is in the first and Y in the second, in the next
    const make = (grouped: boolean) => {
      const { nodes, at } = spec('A C B X Y', 'A>Y C>Y B>X A>X');
      const group = new Map([...'ACBXY'].map((id, i) => [at(id), i % 3 === 2 || id === 'Y' ? 1 : 0]));
      const { ahead, behind } = rank(nodes);
      const columns = [
        [at('A'), at('C'), at('B')],
        [at('X'), at('Y')],
      ];
      order(columns, ahead, behind, 60, grouped ? n => group.get(n) ?? 0 : undefined);
      return columns.map(ids);
    };
    assert.deepStrictEqual(
      make(false),
      [
        ['C', 'A', 'B'],
        ['Y', 'X'],
      ],
      'by the wires alone, X leaves the first group',
    );
    assert.deepStrictEqual(
      make(true),
      [
        ['A', 'C', 'B'],
        ['X', 'Y'],
      ],
      'with its group, nothing does',
    );
  },
);

c.done();
