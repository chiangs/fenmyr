// Where the cards of a swim-lane chart go, and the box of each lane (#464): one lane for each person or team, stacked in the
// order given and as wide as each other, with the steps in columns that follow the flow across all the lanes, so a handoff
// runs from one lane into the next column of another. It reads no board and draws nothing, and the same input always gives
// the same positions, so Node tests it.
import { across, type Box, type Edge, GAP, graph, pulls, type Spot, settle, wire } from './chartLayout.ts';
import { type Node, order, rank } from './chartRank.ts';

/** The cards of one lane, in the order they were listed. */
export type LaneCards = { cards: readonly Box[] };
/** The room a lane keeps round its cards: `side` to the left and right of them and under them, and `top` above, for the
 *  lane's name. */
export type LanePad = { side: number; top: number };
/** A lane's box, from the top left of the cards, and which of the lanes given it is. */
type LaidLane = { lane: number; x: number; y: number; w: number; h: number };
export type LaidLanes = { spots: Map<string, Spot>; lanes: LaidLane[] };

/** The top left of each card, whole pixels, and the box of each lane that has cards, in the order they were given, with
 *  the smallest x and y of the cards at 0. A card is in the lane that lists it first, and a lane with no cards is left
 *  out. Each card's column is the one the flow gives it over every wire of the chart, whatever lane it is in, and the cards
 *  of a lane's column are ordered among themselves by `order()` with the lane as its group, since one ordered over the
 *  whole column would pull a card out of its lane, and ordered by lane alone would not see the wires between lanes. Each
 *  lane has a line that its steps run along, and the cards of a column stand round it, nearest the cards before them in the
 *  same lane. A wire that skips a column in its own lane holds its line, and the cards of that column keep clear of it. A
 *  lane is as tall as its tallest column, and all are as wide as the columns. */
export function layoutLanes(lanes: readonly LaneCards[], edges: readonly Edge[], pad: LanePad): LaidLanes {
  const seen = new Set<string>(),
    held = lanes
      .map((l, lane) => ({
        lane,
        cards: l.cards.filter(b => {
          const first = !seen.has(b.id);
          seen.add(b.id);
          return first;
        }),
      }))
      .filter(l => l.cards.length);
  const { nodes, rooms } = graph(
    held.flatMap(l => l.cards),
    edges,
  );
  if (!nodes.length) return { spots: new Map(), lanes: [] };
  const laneOfId = new Map(held.flatMap((l, i) => l.cards.map(b => [b.id, i] as const)));
  const at = new Map<Node, number>(nodes.map(n => [n, laneOfId.get(n.id) ?? 0]));
  const lane = (n: Node) => at.get(n) ?? 0;

  const ranked = rank(nodes);
  const colOf = (n: Node) => ranked.rank.get(n) ?? 0;
  const columns: Node[][] = [];
  for (const n of nodes) {
    const column = columns[colOf(n)];
    if (column) column.push(n);
    else columns[colOf(n)] = [n];
  }
  // A waypoint holds a wire's line where it crosses a column, so the cards of that column keep clear of it. On a wire that
  // stays in its lane it stands in that lane, level with the wire's cards. A wire between lanes runs on a slant that the
  // line of the lane it is in says nothing of, and a waypoint on that line would push a card toward the wire as often as
  // away, so its waypoints only keep the order of the column, in the lane of the card the wire goes to (`slanted`).
  const slanted = new Set<Node>();
  const wired = wire(nodes, ranked, (d, waypoint, from, to) => {
    at.set(waypoint, lane(to));
    if (lane(from) !== lane(to)) slanted.add(waypoint);
    columns[d]?.push(waypoint);
  });
  for (const column of columns) column.sort((p, q) => lane(p) - lane(q));
  order(columns, wired.out, wired.into, GAP.card, lane);

  // Each lane's column on its own, round the lane's line, which is 0: the cards stand nearest the cards before them in the
  // same lane, and a column of one card stands on the line. A card does not follow a waypoint on a wire between lanes.
  const { count: pull, holds } = pulls(wired);
  const count = (n: Node) => (slanted.has(n) ? 0 : pull(n));
  const middle = new Map<Node, number>();
  for (const column of columns) {
    for (const i of held.keys()) {
      const cell = column.filter(n => lane(n) === i && !slanted.has(n));
      const aim = cell.map(n => {
        const back = (wired.into.get(n) ?? []).filter(m => lane(m) === i);
        const weight = back.reduce((sum, m) => sum + count(m), 0);
        return back.reduce((sum, m) => sum + count(m) * (middle.get(m) ?? 0), 0) / (weight || 1);
      });
      const mids = settle(cell, aim, cell.map(holds));
      for (const [k, n] of cell.entries()) middle.set(n, mids[k] ?? 0);
    }
  }

  const { x, width } = across(columns, ranked.rank, rooms);
  const left = (n: Node) => Math.round((x[colOf(n)] ?? 0) + ((width[colOf(n)] ?? 0) - n.w) / 2);
  const right = Math.max(...nodes.map(n => left(n) + n.w));
  const spots = new Map<string, Spot>(),
    laid: LaidLane[] = [];
  let down = 0;
  for (const [i, { lane: given }] of held.entries()) {
    const mine = nodes.filter(n => lane(n) === i),
      from = (n: Node) => Math.round((middle.get(n) ?? 0) - n.h / 2),
      first = Math.min(...mine.map(from)),
      inner = Math.max(...mine.map(n => from(n) + Math.ceil(n.h))) - first;
    for (const n of mine) spots.set(n.id, { x: left(n), y: down + from(n) - first });
    laid.push({ lane: given, x: -pad.side, y: down - pad.top, w: right + pad.side * 2, h: pad.top + inner + pad.side });
    down += inner + pad.side + GAP.lane + pad.top;
  }
  return { spots, lanes: laid };
}
