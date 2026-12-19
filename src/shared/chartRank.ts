// What a flow chart and the shapes built on it share: the column each card belongs in, with a wire that closes a loop
// left out of the count, and the order of the cards in a column that cuts crossings (#464). It reads no board and draws
// nothing, and the same input always gives the same answer, so Node tests it.

/** A card in a chart, joined to the cards its wires lead to (`to`) and come from (`from`), in wire order. */
export type Node = { id: string; w: number; h: number; to: Node[]; from: Node[] };
export type Links = Map<Node, Node[]>;

export type Ranked = {
  /** The column of each card: its longest path from a start over the wires that are kept. */
  rank: Map<Node, number>;
  /** The cards each card's kept wires lead to, and come from, in wire order. */
  ahead: Links;
  behind: Links;
  /** The wires left out because they close a loop ("try again"), each as the card it leaves and the one it returns to. */
  loops: [Node, Node][];
};

/** Ranks the cards from left to right. Depth first from the cards nothing leads into, in input order, or from the first
 *  card when every card has a wire in: a wire to a card still being walked closes a loop and is left out. A card still
 *  unwalked after that is in a loop nothing leads into, so each such card in input order is walked from too. A kept wire
 *  always goes to a higher rank and a loop wire to a lower one, which is how the two are told apart. */
export function rank(nodes: Node[]): Ranked {
  const state = new Map<Node, 'open' | 'done'>();
  const finished: Node[] = [];
  const kept = new Map<Node, Node[]>();
  const loops: [Node, Node][] = [];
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
      if (seen === 'open') {
        loops.push([top.node, next]);
        continue;
      }
      const list = kept.get(top.node);
      if (list) list.push(next);
      else kept.set(top.node, [next]);
      if (!seen) {
        state.set(next, 'open');
        path.push({ node: next, next: 0 });
      }
    }
  };
  const starts = nodes.filter(n => !n.from.length);
  for (const n of [...(starts.length ? starts : nodes.slice(0, 1)), ...nodes]) if (!state.has(n)) walk(n);

  // the finishing order, reversed, puts every card after the ones that lead to it
  const depth = new Map(nodes.map(n => [n, 0]));
  for (const n of finished.toReversed()) {
    for (const m of kept.get(n) ?? []) depth.set(m, Math.max(depth.get(m) ?? 0, (depth.get(n) ?? 0) + 1));
  }
  const at = (n: Node) => depth.get(n) ?? 0;
  const ahead: Links = new Map(nodes.map(n => [n, n.to.filter(m => at(m) > at(n))]));
  const behind: Links = new Map(nodes.map(n => [n, n.from.filter(m => at(m) < at(n))]));
  return { rank: depth, ahead, behind, loops };
}

/** Sorts each column in place to cut crossings. The columns are first stacked evenly, `gap` apart, then ordered by the
 *  mean height of the cards that lead into each card, left to right, and then of the cards it leads to, right to left.
 *  A card with no card on the far side stays where it stands among those that have one. With a `group`, such as a swim
 *  lane, a card never leaves its group: they stay in the order the groups have, which the columns must already be in,
 *  and the cards of each are ordered among themselves by where every card they are wired to is stacked. */
export function order(
  columns: Node[][],
  ahead: Links,
  behind: Links,
  gap: number,
  group: (n: Node) => number = () => 0,
): void {
  const middle = new Map<Node, number>();
  const stack = (column: Node[]) => {
    let top = -(column.reduce((sum, n) => sum + n.h, 0) + gap * (column.length - 1)) / 2;
    for (const n of column) {
      middle.set(n, top + n.h / 2);
      top += n.h + gap;
    }
  };
  columns.forEach(stack);
  const sweep = (column: Node[], links: Links) => {
    const key = new Map(
      column.map(n => {
        const linked = links.get(n) ?? [];
        if (!linked.length) return [n, middle.get(n) ?? 0];
        return [n, linked.reduce((sum, m) => sum + (middle.get(m) ?? 0), 0) / linked.length];
      }),
    );
    column.sort((p, q) => group(p) - group(q) || (key.get(p) ?? 0) - (key.get(q) ?? 0));
    stack(column);
  };
  for (const column of columns.slice(1)) sweep(column, behind);
  for (const column of columns.slice(0, -1).toReversed()) sweep(column, ahead);
}
