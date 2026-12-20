// Her charts (#464): cards she names, laid out evenly by layoutChart from the wires among them and framed with their name.
// A chart of cards made in this reply goes at the nearest empty spot to the view; one of cards already on the board is laid
// out where they were, so "tidy this flow chart" stays where it is. Swim lanes are drawn by chartLanes.ts.
import type { BoardLists } from '../../shared/changes.ts';
import { layoutChart } from '../../shared/chartLayout.ts';
import type { Card } from '../../shared/model.ts';
import type { Chart } from '../../shared/myraReply.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { edgesOf, straighten } from './chartEdges.ts';
import { framingOf, putFrame, topLeft } from './chartFrame.ts';
import { drawLanes } from './chartLanes.ts';

type Point = { x: number; y: number };
type Flowed = Exclude<Chart, { shape: 'lanes' }>;

/** What a chart is drawn on: the board's lists, and what the plan knows about the reply around it. */
export type ChartRoom = {
  b: BoardLists;
  /** A card's id from the id or the key she wrote, as the ends of a wire are read. */
  endOf: (end: string) => string | undefined;
  /** The cards that were on the board before the reply changed anything. */
  was: ReadonlySet<string>;
  /** The wires that were on the board before it did, so a wire it drew is told from one the person had. */
  wasWires: ReadonlySet<string>;
  /** Whether a card may be moved: not the one being typed in, and not one a collection lays out. */
  free: (c: Card) => boolean;
  /** The middle of the open part of the view, which a new chart goes nearest to. */
  open: Point;
  /** A process board, where a section is a person, so a chart is named in a Big title above it instead. */
  process: boolean;
  /** How wide words are as a wire draws them. */
  measure: (words: string) => number;
  /** Records that the reply made or moved a card. */
  touch: (id: string) => void;
};

// A card is laid out by one chart: the first to name it keeps it, and a later chart that names it too goes on without it,
// since drawing it again would pull it out of the first, leaving a hole in the chart and a section sized for it.
export function drawCharts(charts: readonly Chart[], room: ChartRoom) {
  const drawn = new Set<string>();
  for (const chart of charts)
    for (const id of chart.shape === 'lanes' ? drawLanes(chart, room, drawn) : drawChart(chart, room, drawn))
      drawn.add(id);
}

// The cards of a chart that exist and may be moved, once each, in her order. On a process board a step in a section is in
// a person's lane, which a chart would take it out of, so it stays where it is.
function cardsOf(chart: Flowed, room: ChartRoom, drawn: ReadonlySet<string>): Card[] {
  const lanes = room.process ? room.b.cards.filter(c => c.type === 'section') : [],
    seen = new Set(drawn);
  return chart.cards.flatMap(end => {
    const id = room.endOf(end),
      c = id === undefined || seen.has(id) ? undefined : room.b.cards.find(x => x.id === id);
    if (!c || !room.free(c) || (room.was.has(c.id) && lanes.some(s => sitsIn(s, c)))) return [];
    seen.add(c.id);
    return [c];
  });
}

// The ids of the cards it laid out: none when fewer than two are left to make a chart
function drawChart(chart: Flowed, room: ChartRoom, drawn: ReadonlySet<string>): string[] {
  const { b } = room,
    cards = cardsOf(chart, room, drawn);
  if (cards.length < 2) return [];
  const byId = new Map(cards.map(c => [c.id, c])),
    placeOf = (id: string) => (room.was.has(id) ? byId.get(id) : undefined),
    wires = b.wires.filter(w => byId.has(w.a) && byId.has(w.b)),
    spots = layoutChart(cards, edgesOf(wires, chart.shape, room, placeOf), chart.shape),
    at = (c: Card) => spots.get(c.id) ?? { x: 0, y: 0 },
    block = { w: Math.max(...cards.map(c => at(c).x + c.w)), h: Math.max(...cards.map(c => at(c).y + c.h)) };
  const was = cards.filter(c => room.was.has(c.id)),
    framing = framingOf(chart.name?.trim(), was, new Set(byId.keys()), room),
    origin = topLeft(cards, block, framing, room);
  const moved = new Set<string>();
  for (const c of cards) {
    const x = origin.x + at(c).x,
      y = origin.y + at(c).y;
    if (room.was.has(c.id) && (c.x !== x || c.y !== y)) moved.add(c.id);
    c.x = x;
    c.y = y;
    room.touch(c.id);
  }
  for (const w of wires)
    if (room.was.has(w.a) && room.was.has(w.b) && (moved.has(w.a) || moved.has(w.b))) straighten(w);
  putFrame(framing, origin, block, room);
  return cards.map(c => c.id);
}
