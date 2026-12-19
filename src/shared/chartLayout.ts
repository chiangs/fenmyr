// Where each card of a chart goes, from the cards' sizes and the wires between them: a flow left to right or a tree top
// down, evenly spaced with nothing overlapping, so Myra never guesses pixels (#464). It reads no board and draws
// nothing, and the same input always gives the same positions, so Node tests it.
import { type Node, order, rank } from './chartRank.ts';

export type Box = { id: string; w: number; h: number };
/** `a` comes before `b` in a flow, and sits above it in a tree. */
export type Edge = { a: string; b: string };
export type Shape = 'flow' | 'tree';
type Spot = { x: number; y: number };

// The room around cards, near what the Flow chart and Org chart starters give theirs (src/web/model/wireStarters.ts)
// and wide enough for the words on a wire.
const GAP = {
  column: 100, // between a flow's columns
  card: 60, // between the cards stacked in one column
  sibling: 40, // between neighbours in a tree and in the row of cards nothing joins
  trees: 80, // between one root's tree and the next
  level: 120, // between a tree's levels
  loose: 120, // between a chart and the row of cards nothing joins
};

// a size that is no number or below nothing counts as none, so one bad card cannot turn every position into NaN
const size = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

// The cards in input order, each with the cards its wires lead to and come from in wire order. A wire to a card that is
// not there, from a card to itself or a second wire between the same two cards is left out, and so is a second card
// with an id the first has.
function graph(boxes: readonly Box[], edges: readonly Edge[]): Node[] {
  const byId = new Map<string, Node>();
  for (const box of boxes) {
    if (!byId.has(box.id)) byId.set(box.id, { id: box.id, w: size(box.w), h: size(box.h), to: [], from: [] });
  }
  for (const { a, b } of edges) {
    const head = byId.get(a),
      tail = byId.get(b);
    if (!head || !tail || head === tail || head.to.includes(tail)) continue;
    head.to.push(tail);
    tail.from.push(head);
  }
  return [...byId.values()];
}

/** The middles of the cards of one column, top to bottom, nearest their aims with `GAP.card` kept between cards. Cards that
 *  would run into each other become one block that takes the shift moving them least (pool adjacent violators, on each
 *  aim less how far its card must stand below the first). */
function settle(column: Node[], aim: number[]): number[] {
  const stand: number[] = [];
  for (const [i, n] of column.entries()) {
    const above = column[i - 1];
    stand.push(above ? (stand[i - 1] ?? 0) + (above.h + n.h) / 2 + GAP.card : 0);
  }
  const blocks: { at: number; cards: number }[] = [];
  for (const [i, want] of aim.entries()) {
    let block = { at: want - (stand[i] ?? 0), cards: 1 };
    for (let last = blocks.at(-1); last && last.at > block.at; last = blocks.at(-1)) {
      blocks.pop();
      const cards = last.cards + block.cards;
      block = { at: (last.at * last.cards + block.at * block.cards) / cards, cards };
    }
    blocks.push(block);
  }
  return blocks.flatMap(b => Array.from({ length: b.cards }, () => b.at)).map((at, i) => at + (stand[i] ?? 0));
}

/** Columns from left to right, in the order `order()` gives them. A card aims at the mean middle of the cards that lead
 *  into it, so a chain after a split runs straight on, and the cards of a column are kept apart by the least movement. */
function flow(nodes: Node[]): Map<Node, Spot> {
  const { rank: depth, ahead, behind } = rank(nodes);
  const columns: Node[][] = [];
  for (const n of nodes) {
    const r = depth.get(n) ?? 0;
    columns[r] = [...(columns[r] ?? []), n];
  }
  order(columns, ahead, behind, GAP.card);

  const middle = new Map<Node, number>();
  for (const column of columns) {
    const aim = column.map(n => {
      const back = behind.get(n) ?? [];
      return back.reduce((sum, m) => sum + (middle.get(m) ?? 0), 0) / (back.length || 1);
    });
    const at = settle(column, aim);
    for (const [i, n] of column.entries()) middle.set(n, at[i] ?? 0);
  }
  const spots = new Map<Node, Spot>();
  let x = 0;
  for (const column of columns) {
    const width = Math.max(...column.map(n => n.w));
    for (const n of column) spots.set(n, { x: x + (width - n.w) / 2, y: (middle.get(n) ?? 0) - n.h / 2 });
    x += width + GAP.column;
  }
  return spots;
}

type Row = { l: number; r: number };

/** Levels from the top, a card's level its rank: its parent is the first wire into it from the deepest card, so every
 *  wire that is not a loop goes down, and its children are in wire order. A card with only loop wires into it is a
 *  root. Each parent sits centred over its children, and a subtree that would run into the one to its left moves right. */
function tree(nodes: Node[]): Map<Node, Spot> {
  const { rank: depth } = rank(nodes);
  const level = (n: Node) => depth.get(n) ?? 0;
  const parent = new Map<Node, Node>();
  for (const n of nodes) {
    const above = n.from.find(m => level(m) === level(n) - 1);
    if (above) parent.set(n, above);
  }
  const childrenOf = (p: Node) => p.to.filter(c => parent.get(c) === p);
  const roots = nodes.filter(n => !parent.has(n));
  const downward = [...roots];
  for (const n of downward) downward.push(...childrenOf(n));

  // Each subtree is measured by how far it reaches left and right on each of its levels, from its top card's left
  // edge, and a card's `offset` is where its left edge sits against its parent's (a root's against the first root's).
  const extent = new Map<Node, Row[]>();
  const offset = new Map<Node, number>();
  const join = (heads: Node[], gap: number): Row[] => {
    const rows: Row[] = [];
    for (const head of heads) {
      const own = extent.get(head) ?? [];
      const beside = rows.length
        ? Math.ceil(Math.max(...own.map((row, d) => (rows[d] ? rows[d].r + gap - row.l : Number.NEGATIVE_INFINITY))))
        : 0;
      offset.set(head, beside);
      own.forEach((row, d) => {
        const seen = rows[d];
        rows[d] = {
          l: Math.min(seen?.l ?? Number.POSITIVE_INFINITY, beside + row.l),
          r: Math.max(seen?.r ?? Number.NEGATIVE_INFINITY, beside + row.r),
        };
      });
    }
    return rows;
  };
  for (const n of downward.toReversed()) {
    const kids = childrenOf(n);
    const below = join(kids, GAP.sibling);
    const [span] = below;
    const left = span ? Math.round((span.l + span.r) / 2 - n.w / 2) : 0;
    for (const c of kids) {
      offset.set(c, (offset.get(c) ?? 0) - left);
      extent.delete(c);
    }
    extent.set(n, [{ l: 0, r: n.w }, ...below.map(row => ({ l: row.l - left, r: row.r - left }))]);
  }
  join(roots, GAP.trees);

  const tall: number[] = [];
  for (const n of downward) tall[level(n)] = Math.max(tall[level(n)] ?? 0, n.h);
  let top = 0;
  const tops = tall.map(h => {
    const here = top;
    top += h + GAP.level;
    return here;
  });
  const spots = new Map<Node, Spot>();
  for (const n of downward) {
    const p = parent.get(n);
    const x = (p ? (spots.get(p)?.x ?? 0) : 0) + (offset.get(n) ?? 0);
    spots.set(n, { x, y: tops[level(n)] ?? 0 });
  }
  return spots;
}

/** The top left of each box, whole pixels, with the block's smallest x and y at 0. Boxes no wire joins, when others
 *  have one, go in a row below the chart; with no wires at all every box is in one row. A wire to an id that is not in
 *  `boxes` and a wire from a box to itself are ignored. */
export function layoutChart(boxes: readonly Box[], edges: readonly Edge[], shape: Shape): Map<string, Spot> {
  const nodes = graph(boxes, edges);
  if (!nodes.length) return new Map();
  const joined = nodes.filter(n => n.from.length || n.to.length);
  const spots = joined.length ? (shape === 'flow' ? flow(joined) : tree(joined)) : new Map<Node, Spot>();

  const chart = [...spots].map(([n, s]) => ({ left: s.x, bottom: s.y + n.h }));
  let x = chart.length ? Math.min(...chart.map(c => c.left)) : 0;
  const y = chart.length ? Math.max(...chart.map(c => c.bottom)) + GAP.loose : 0;
  for (const n of nodes) {
    if (spots.has(n)) continue;
    spots.set(n, { x, y });
    x += n.w + GAP.sibling;
  }

  const all = [...spots.values()];
  const left = Math.min(...all.map(s => s.x)),
    top = Math.min(...all.map(s => s.y));
  return new Map(
    nodes.map(n => {
      const s = spots.get(n) ?? { x: left, y: top };
      return [n.id, { x: Math.round(s.x - left), y: Math.round(s.y - top) }];
    }),
  );
}
