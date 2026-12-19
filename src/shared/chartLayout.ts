// Where each card of a chart goes, from the cards' sizes and the wires between them: a flow left to right or a tree top
// down, evenly spaced with nothing overlapping, so Myra never guesses pixels (#464). It reads no board and draws
// nothing, and the same input always gives the same positions, so Node tests it.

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

type Node = { box: Box; w: number; h: number; to: Node[]; from: Node[] };

// a size that is no number or below nothing counts as none, so one bad card cannot turn every position into NaN
const size = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

// The cards in input order, each with the cards its wires lead to and come from in wire order. A wire to a card that is
// not there, from a card to itself or a second wire between the same two cards is left out, and so is a second card
// with an id the first has.
function graph(boxes: readonly Box[], edges: readonly Edge[]): Node[] {
  const byId = new Map<string, Node>();
  for (const box of boxes) {
    if (!byId.has(box.id)) byId.set(box.id, { box, w: size(box.w), h: size(box.h), to: [], from: [] });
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

/** Columns from left to right: a card's column is its longest path from a start, a wire that closes a loop ("try
 *  again") left out of the count. Each column is stacked evenly on one centre line, its cards ordered by the mean
 *  height of the cards that lead to them and then of the ones they lead to, to cut crossings. */
function flow(nodes: Node[]): Map<Node, Spot> {
  // Depth first from the cards nothing leads to, in input order, or from the first card when every card has a wire in.
  // A wire to a card still being walked closes a loop and is not followed again. A card still unwalked after that is in
  // a loop nothing leads into, so each such card in input order is walked from too.
  const state = new Map<Node, 'open' | 'done'>();
  const finished: Node[] = [];
  const ahead = new Map<Node, Node[]>(),
    behind = new Map<Node, Node[]>();
  const walk = (start: Node) => {
    const path = [{ node: start, next: 0 }];
    state.set(start, 'open');
    for (let top = path.at(-1); top; top = path.at(-1)) {
      const next = top.node.to[top.next++];
      if (!next) {
        state.set(top.node, 'done');
        finished.push(top.node);
        path.pop();
        continue;
      }
      const seen = state.get(next);
      if (seen === 'open') continue;
      ahead.set(top.node, [...(ahead.get(top.node) ?? []), next]);
      behind.set(next, [...(behind.get(next) ?? []), top.node]);
      if (!seen) {
        state.set(next, 'open');
        path.push({ node: next, next: 0 });
      }
    }
  };
  const starts = nodes.filter(n => !n.from.length);
  for (const n of [...(starts.length ? starts : nodes.slice(0, 1)), ...nodes]) if (!state.has(n)) walk(n);

  // the finishing order, reversed, puts every card after the ones that lead to it
  const rank = new Map(nodes.map(n => [n, 0]));
  for (const n of finished.toReversed()) {
    for (const m of ahead.get(n) ?? []) rank.set(m, Math.max(rank.get(m) ?? 0, (rank.get(n) ?? 0) + 1));
  }
  const columns: Node[][] = [];
  for (const n of nodes) {
    const r = rank.get(n) ?? 0;
    columns[r] = [...(columns[r] ?? []), n];
  }

  const middle = new Map<Node, number>();
  const stack = (column: Node[]) => {
    let top = -(column.reduce((sum, n) => sum + n.h, 0) + GAP.card * (column.length - 1)) / 2;
    for (const n of column) {
      middle.set(n, top + n.h / 2);
      top += n.h + GAP.card;
    }
  };
  columns.forEach(stack);
  // a card with no card on the far side stays where it stands among those that have one
  const sweep = (column: Node[], links: Map<Node, Node[]>) => {
    const key = new Map(
      column.map(n => {
        const linked = links.get(n) ?? [];
        if (!linked.length) return [n, middle.get(n) ?? 0];
        return [n, linked.reduce((sum, m) => sum + (middle.get(m) ?? 0), 0) / linked.length];
      }),
    );
    column.sort((p, q) => (key.get(p) ?? 0) - (key.get(q) ?? 0));
    stack(column);
  };
  for (const column of columns.slice(1)) sweep(column, behind);
  for (const column of columns.slice(0, -1).toReversed()) sweep(column, ahead);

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

/** Levels from the top: a card's parent is the first wire into it, so the others do not shape the tree, and its
 *  children are in wire order. Each parent sits centred over its children, and a subtree that would run into the one
 *  to its left moves right. */
function tree(nodes: Node[]): Map<Node, Spot> {
  const parent = new Map<Node, Node>();
  for (const n of nodes) {
    const first = n.from[0];
    if (first) parent.set(n, first);
  }
  const childrenOf = (p: Node) => p.to.filter(c => parent.get(c) === p);
  const reached = new Set<Node>();
  const mark = (root: Node) => {
    const todo = [root];
    for (let n = todo.pop(); n; n = todo.pop()) {
      if (reached.has(n)) continue;
      reached.add(n);
      todo.push(...childrenOf(n));
    }
  };
  for (const n of nodes) if (!parent.has(n)) mark(n);
  // First wires that run in a ring give those cards a parent each and no root: the ring is cut at its first card in
  // the input, which becomes a root.
  const at = new Map(nodes.map((n, i) => [n, i]));
  for (const n of nodes) {
    if (reached.has(n)) continue;
    const walked: Node[] = [];
    let m: Node | undefined = n;
    while (m && !walked.includes(m)) {
      walked.push(m);
      m = parent.get(m);
    }
    const ring = m ? walked.slice(walked.indexOf(m)) : [];
    const cut = ring.toSorted((p, q) => (at.get(p) ?? 0) - (at.get(q) ?? 0))[0] ?? n;
    parent.delete(cut);
    mark(cut);
  }

  const roots = nodes.filter(n => !parent.has(n));
  // each card after its parent, with its level
  const order = [...roots];
  const level = new Map(roots.map(n => [n, 0]));
  for (const n of order) {
    for (const c of childrenOf(n)) {
      level.set(c, (level.get(n) ?? 0) + 1);
      order.push(c);
    }
  }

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
  for (const n of order.toReversed()) {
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
  for (const n of order) {
    const d = level.get(n) ?? 0;
    tall[d] = Math.max(tall[d] ?? 0, n.h);
  }
  let top = 0;
  const tops = tall.map(h => {
    const here = top;
    top += h + GAP.level;
    return here;
  });
  const spots = new Map<Node, Spot>();
  for (const n of order) {
    const p = parent.get(n);
    const x = (p ? (spots.get(p)?.x ?? 0) : 0) + (offset.get(n) ?? 0);
    spots.set(n, { x, y: tops[level.get(n) ?? 0] ?? 0 });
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
      return [n.box.id, { x: Math.round(s.x - left), y: Math.round(s.y - top) }];
    }),
  );
}
