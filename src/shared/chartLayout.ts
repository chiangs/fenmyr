// Where each card of a chart goes, from the cards' sizes and the wires between them: a flow left to right or a tree top
// down, evenly spaced with nothing overlapping, so Myra never guesses pixels (#464). It reads no board and draws
// nothing, and the same input always gives the same positions, so Node tests it.
import { type Links, type Node, order, type Ranked, rank } from './chartRank.ts';

export type Box = { id: string; w: number; h: number };
/** `a` comes before `b` in a flow, and sits above it in a tree. `room`: how much of a wire the words on it need, in px, which
 *  a flow gives it between the near edges of the two cards, and a tree between its levels, or more where the wire skips a
 *  column or a level. `loose`: a wire that places no card, such as a dotted line in a tree to a card that has a parent
 *  already, whose words still need their room. */
export type Edge = { a: string; b: string; room?: number | undefined; loose?: true | undefined };
export type Shape = 'flow' | 'tree';
export type Spot = { x: number; y: number };

// The room around cards, near what the Flow chart and Org chart starters give theirs (src/web/model/wireStarters.ts)
// and wide enough for the words on a wire.
export const GAP = {
  column: 100, // between a flow's columns
  card: 60, // between the cards stacked in one column
  sibling: 40, // between neighbours in a tree and in the row of cards nothing joins
  trees: 80, // between one root's tree and the next
  level: 120, // between a tree's levels
  loose: 120, // between a chart and the row of cards nothing joins
  lane: 30, // between one swim lane and the next, as the Swim lanes starter keeps
};

// a size that is no number or below nothing counts as none, so one bad card cannot turn every position into NaN
const size = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

type Rooms = Map<Node, Map<Node, number>>;

// The cards in input order, each with the cards its wires lead to and come from in wire order, and the room the words on
// each wire need. A wire to a card that is not there, from a card to itself or a second wire between the same two cards
// is left out, and so is a second card with an id the first has.
export function graph(boxes: readonly Box[], edges: readonly Edge[]): { nodes: Node[]; rooms: Rooms } {
  const byId = new Map<string, Node>(),
    rooms: Rooms = new Map();
  for (const box of boxes) {
    if (!byId.has(box.id)) byId.set(box.id, { id: box.id, w: size(box.w), h: size(box.h), to: [], from: [] });
  }
  for (const { a, b, room, loose } of edges) {
    const head = byId.get(a),
      tail = byId.get(b);
    if (!head || !tail || head === tail || (!loose && head.to.includes(tail))) continue;
    if (!loose) {
      head.to.push(tail);
      tail.from.push(head);
    }
    const need = size(room ?? 0),
      had = rooms.get(head)?.get(tail) ?? 0;
    if (need > had) rooms.set(head, (rooms.get(head) ?? new Map()).set(tail, need));
  }
  return { nodes: [...byId.values()], rooms };
}

// How much more a waypoint counts than a card, and a card that a waypoint leads to, where the cards of a column are kept apart
// and where a card aims. A waypoint holds a straight wire's place, and the cards move round it.
const WAYPOINT = 100;
// The most waypoints a card brings to a chart. Past that a wire runs straight, since a chart of cards that all lead to each
// other cannot be read whatever is done, and the time stays in step with the number of cards.
const WAYPOINTS_PER_CARD = 40;

/** The middles of the cards of one column, top to bottom, nearest their aims with `GAP.card` kept between cards. Cards that
 *  would run into each other become one block that takes the shift moving them least, each weighted by `weight` (pool
 *  adjacent violators, on each aim less how far its card must stand below the first). */
export function settle(column: Node[], aim: number[], weight: number[]): number[] {
  const stand: number[] = [];
  for (const [i, n] of column.entries()) {
    const above = column[i - 1];
    stand.push(above ? (stand[i - 1] ?? 0) + (above.h + n.h) / 2 + GAP.card : 0);
  }
  const blocks: { at: number; weight: number; cards: number }[] = [];
  for (const [i, want] of aim.entries()) {
    let block = { at: want - (stand[i] ?? 0), weight: weight[i] ?? 1, cards: 1 };
    for (let last = blocks.at(-1); last && last.at > block.at; last = blocks.at(-1)) {
      blocks.pop();
      const total = last.weight + block.weight;
      block = {
        at: (last.at * last.weight + block.at * block.weight) / total,
        weight: total,
        cards: last.cards + block.cards,
      };
    }
    blocks.push(block);
  }
  return blocks.flatMap(b => Array.from({ length: b.cards }, () => b.at)).map((at, i) => at + (stand[i] ?? 0));
}

type Place = (d: number, waypoint: Node, a: Node, b: Node) => void;
type Wired = { waypoints: Set<Node>; out: Links; into: Links };

/** The wires of a flow as links, each from a card to a card or a waypoint. A wire that skips columns, and a wire that closes
 *  a loop, read as one from the card it returns to, pass through a waypoint: a card with no size in each column `d` in
 *  between, which `place` puts in that column for the wire from `a` to `b`, so the cards of that column are ordered and
 *  kept clear of it. A card's wires share its waypoints. */
export function wire(nodes: Node[], ranked: Ranked, place: Place): Wired {
  const { rank: depth, ahead, loops } = ranked;
  const wired: Wired = { waypoints: new Set(), out: new Map(), into: new Map() };
  const add = (links: Links, key: Node, value: Node) => {
    const list = links.get(key);
    if (list) list.push(value);
    else links.set(key, [value]);
  };
  const trunk = new Map<Node, Node[]>();
  const run = (a: Node, b: Node) => {
    const own = trunk.get(a) ?? [];
    trunk.set(a, own);
    const first = (depth.get(a) ?? 0) + 1;
    const last = (depth.get(b) ?? 0) - 1;
    let from = a;
    for (let d = first; d <= last; d++) {
      let waypoint = own[d - first];
      if (!waypoint) {
        if (wired.waypoints.size >= WAYPOINTS_PER_CARD * nodes.length) break;
        waypoint = { id: '', w: 0, h: 0, to: [], from: [] };
        own.push(waypoint);
        wired.waypoints.add(waypoint);
        place(d, waypoint, a, b);
        add(wired.out, from, waypoint);
        add(wired.into, waypoint, from);
      }
      from = waypoint;
    }
    add(wired.out, from, b);
    add(wired.into, b, from);
  };
  for (const [a, list] of ahead) for (const b of list) run(a, b);
  for (const [tail, head] of loops) if (!ahead.get(head)?.includes(tail)) run(head, tail);
  return wired;
}

/** The gap after each column of a flow or level of a tree, `base` or more where the words on a wire need it. `extents`: the
 *  width of each column or the height of each level. A wire between neighbours needs its room across the gap, and one that
 *  skips some, or returns to an earlier one, across every gap it spans and the columns between, so each of those gaps
 *  grows by an equal share of what is short. A gap only grows, so a wire that had enough still has. A wire to a card that
 *  is in no column, one that nothing else is wired to, has no gap to widen. */
function gapsFor(extents: number[], rank: Map<Node, number>, rooms: Rooms, base: number): number[] {
  const gaps = extents.map(() => base),
    sum = (list: number[]) => list.reduce((total, n) => total + n, 0);
  for (const [head, tails] of rooms) {
    for (const [tail, room] of tails) {
      const from = rank.get(head),
        to = rank.get(tail);
      if (from === undefined || to === undefined) continue;
      const lo = Math.min(from, to),
        hi = Math.max(from, to),
        short = room - sum(gaps.slice(lo, hi)) - sum(extents.slice(lo + 1, hi));
      if (hi > lo && short > 0) for (let c = lo; c < hi; c++) gaps[c] = (gaps[c] ?? 0) + Math.ceil(short / (hi - lo));
    }
  }
  return gaps;
}

/** How much a card or waypoint pulls on where the next card aims, and how hard it keeps its own place when a column is
 *  spread. A waypoint does both strongly, so a card moves round a wire's line rather than the line bending. */
export function pulls({ waypoints, into }: Wired) {
  return {
    count: (n: Node) => (waypoints.has(n) ? WAYPOINT : 1),
    holds: (n: Node) => (waypoints.has(n) || (into.get(n) ?? []).some(m => waypoints.has(m)) ? WAYPOINT : 1),
  };
}

/** Where each column of a flow starts across, and how wide it is: as wide as its widest card, with `GAP.column` after it,
 *  or the room for the words on the wires that cross the gap. A waypoint has no width. */
export function across(columns: Node[][], rank: Map<Node, number>, rooms: Rooms): { x: number[]; width: number[] } {
  const width = columns.map(column => column.reduce((most, n) => Math.max(most, n.w), 0)),
    gaps = gapsFor(width, rank, rooms, GAP.column);
  let x = 0;
  return {
    width,
    x: width.map((w, c) => {
      const here = x;
      x += w + (gaps[c] ?? GAP.column);
      return here;
    }),
  };
}

/** Columns from left to right, in the order `order()` gives them. A card aims at the mean middle of the cards and waypoints
 *  that lead into it, a waypoint counting for more, so a chain after a split runs straight on and a wire that skips cards
 *  keeps its line. The cards of a column are kept apart by the least movement, those on a waypoint's wire moving least. */
function flow(nodes: Node[], rooms: Rooms): Map<Node, Spot> {
  const ranked = rank(nodes);
  const columns: Node[][] = [];
  for (const n of nodes) {
    const r = ranked.rank.get(n) ?? 0;
    const column = columns[r];
    if (column) column.push(n);
    else columns[r] = [n];
  }
  const wired = wire(nodes, ranked, (d, waypoint) => columns[d]?.push(waypoint));
  const { waypoints, out, into } = wired;
  order(columns, out, into, GAP.card);

  // laneLayout.ts has this loop for each lane's cell of a column, so a change to how a card aims or a column settles is made
  // in both
  const middle = new Map<Node, number>();
  const { count, holds } = pulls(wired);
  for (const column of columns) {
    const aim = column.map(n => {
      const back = into.get(n) ?? [];
      const weight = back.reduce((sum, m) => sum + count(m), 0);
      return back.reduce((sum, m) => sum + count(m) * (middle.get(m) ?? 0), 0) / (weight || 1);
    });
    const at = settle(column, aim, column.map(holds));
    for (const [i, n] of column.entries()) middle.set(n, at[i] ?? 0);
  }
  const { x, width } = across(columns, ranked.rank, rooms);
  const spots = new Map<Node, Spot>();
  for (const [c, column] of columns.entries()) {
    for (const n of column) {
      if (!waypoints.has(n))
        spots.set(n, { x: (x[c] ?? 0) + ((width[c] ?? 0) - n.w) / 2, y: (middle.get(n) ?? 0) - n.h / 2 });
    }
  }
  return spots;
}

type Row = { l: number; r: number };

/** Levels from the top, a card's level its rank: its parent is the first wire into it from the deepest card, so every
 *  wire that is not a loop goes down, and its children are in wire order. A card with only loop wires into it is a
 *  root. Each parent sits centred over its children, and a subtree that would run into the one to its left moves right.
 *  A level is as far below the one above as `GAP.level`, or as the words on the wires between them need. */
function tree(nodes: Node[], rooms: Rooms): Map<Node, Spot> {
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
  const gaps = gapsFor(tall, depth, rooms, GAP.level);
  let top = 0;
  const tops = tall.map((h, d) => {
    const here = top;
    top += h + (gaps[d] ?? GAP.level);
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

// how many cards go in a row of those no wire joins, when there is no chart to set its width
const LOOSE_ROW = 4;

/** The top left of each box, whole pixels, with the block's smallest x and y at 0. Boxes no wire joins, when others
 *  have one, go in rows below the chart, each wrapping where the next box would run past the chart's width; with no
 *  wires at all they go in rows of 4. A wire to an id that is not in `boxes` and a wire from a box to itself are
 *  ignored. */
export function layoutChart(boxes: readonly Box[], edges: readonly Edge[], shape: Shape): Map<string, Spot> {
  const { nodes, rooms } = graph(boxes, edges);
  if (!nodes.length) return new Map();
  const joined = nodes.filter(n => n.from.length || n.to.length);
  const spots = joined.length ? (shape === 'flow' ? flow(joined, rooms) : tree(joined, rooms)) : new Map<Node, Spot>();

  const chart = [...spots].map(([n, s]) => ({ left: s.x, right: s.x + n.w, bottom: s.y + n.h }));
  const left = chart.length ? Math.min(...chart.map(c => c.left)) : 0;
  const right = chart.length ? Math.max(...chart.map(c => c.right)) : 0;
  let x = left,
    y = chart.length ? Math.max(...chart.map(c => c.bottom)) + GAP.loose : 0,
    tall = 0,
    count = 0;
  for (const n of nodes) {
    if (spots.has(n)) continue;
    // a row is as wide as the chart, and holds at least a few cards, so a narrow chart doesn't stack them in a column
    if (count >= LOOSE_ROW && x + n.w > right) {
      x = left;
      y += tall + GAP.sibling;
      tall = 0;
      count = 0;
    }
    spots.set(n, { x, y });
    x += n.w + GAP.sibling;
    tall = Math.max(tall, n.h);
    count++;
  }

  const all = [...spots.values()];
  const origin = { x: Math.min(...all.map(s => s.x)), y: Math.min(...all.map(s => s.y)) };
  return new Map(
    nodes.map(n => {
      const s = spots.get(n) ?? origin;
      return [n.id, { x: Math.round(s.x - origin.x), y: Math.round(s.y - origin.y) }];
    }),
  );
}
