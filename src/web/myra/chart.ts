// Her charts (#464): cards she names, laid out evenly by layoutChart from the wires among them and framed with their name.
// A chart of cards made in this reply goes at the nearest empty spot to the view; one of cards already on the board is laid
// out where they were, so "tidy this flow chart" stays where it is.
import type { BoardLists } from '../../shared/changes.ts';
import { type Edge, layoutChart } from '../../shared/chartLayout.ts';
import type { Card, Wire } from '../../shared/model.ts';
import type { Chart } from '../../shared/myraReply.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { parentFirst } from '../../shared/wireKind.ts';
import { cleanLabel } from '../../shared/wireLabel.ts';
import { inBranchOrder } from '../../shared/wireOrder.ts';
import { framingOf, putFrame, topLeft } from './chartFrame.ts';

type Point = { x: number; y: number };

/** What a chart is drawn on: the board's lists, and what the plan knows about the reply around it. */
export type ChartRoom = {
  b: BoardLists;
  /** A card's id from the id or the key she wrote, as the ends of a wire are read. */
  endOf: (end: string) => string | undefined;
  /** The cards that were on the board before the reply changed anything. */
  was: ReadonlySet<string>;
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
  for (const chart of charts) for (const id of drawChart(chart, room, drawn)) drawn.add(id);
}

// The cards of a chart that exist and may be moved, once each, in her order. On a process board a step in a section is in
// a person's lane, which a chart would take it out of, so it stays where it is.
function cardsOf(chart: Chart, room: ChartRoom, drawn: ReadonlySet<string>): Card[] {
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

// The room the words on a wire need between its cards to show whole, from their width: the 8 px a wire's words keep each
// side (web/style.css) and some more for the line to show past them and the arrowhead. A wire's words are cut at the wire's
// length, or at its longest leg when it has square corners, and a flow's gap between columns would otherwise leave both too
// short. An angled wire's horizontal legs are shared by the bar's turn, so the longest is at least half the gap: twice the
// room, whatever the turn. A tree's gap is a level's height, and doubling it for one long label would open that level to
// twice what any wire may have, so a tree keeps to the most for its angled wires too.
const WORDS_PADDING = 16;
const WORDS_ENDS = 24;
// Past this, long words are cut with an ellipsis and shown whole on hover, as on any wire, rather than spreading the chart
const WORDS_MOST = 360;
const roomFor = (w: Wire, measure: ChartRoom['measure'], shape: Chart['shape']): { room?: number } => {
  const words = cleanLabel(w.label);
  if (!words) return {};
  const room = Math.min(Math.ceil(measure(words)) + WORDS_PADDING + WORDS_ENDS, WORDS_MOST) * (w.angled ? 2 : 1);
  return { room: shape === 'tree' ? Math.min(room, WORDS_MOST) : room };
};

// The wires among a chart's cards as the layout reads them: from the card that comes first or sits above. A tree reads a
// Hierarchy wire from its parent, as she does, and leaves a dashed wire out where its card has a solid one, since a dotted
// line to a manager deeper than the real one would otherwise make that the parent, though the room for its words is kept.
// A card whose only wire is dashed, a role not filled yet, still hangs from it. A card's branches keep the order they sit in.
function edgesOf(
  wires: readonly Wire[],
  shape: Chart['shape'],
  room: ChartRoom,
  placeOf: (id: string) => Point | undefined,
): Edge[] {
  const listed = wires.map(w => ({ ...parentFirst(w, placeOf), ...roomFor(w, room.measure, shape) })),
    hasSolid = new Set(listed.filter(l => !l.wire.dash).map(l => l.b)),
    kept = shape === 'tree' ? listed.filter(l => !l.wire.dash || !hasSolid.has(l.b)) : listed,
    // the dotted lines left out place no card, but their words still need room
    loose = listed.flatMap(l =>
      kept.includes(l) || !l.room ? [] : [{ a: l.a, b: l.b, room: l.room, loose: true as const }],
    );
  return [
    ...inBranchOrder(
      kept.map(l => ({ a: l.a, b: l.b, ...(l.room ? { room: l.room } : {}) })),
      placeOf,
    ),
    ...loose,
  ];
}

// A wire between cards that moved is drawn between their new places: the curve she bent, the points she pinned and the
// bar she turned were set for the old ones, and kept they loop, cross a card or squeeze an angled wire. Its kind, words,
// dash, arrowheads and square corners are what the wire is, and stay.
function straighten(w: Wire) {
  delete w.pa;
  delete w.pb;
  delete w.bend;
  delete w.turn;
}

// The ids of the cards it laid out: none when fewer than two are left to make a chart
function drawChart(chart: Chart, room: ChartRoom, drawn: ReadonlySet<string>): string[] {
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
