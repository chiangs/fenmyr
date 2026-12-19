// Her charts (#464): cards she names, laid out evenly by layoutChart from the wires among them and framed with their name.
// A chart of cards made in this reply goes at the nearest empty spot to the view; one of cards already on the board is laid
// out where they were, so "tidy this flow chart" stays where it is.
import type { BoardLists } from '../../shared/changes.ts';
import { type Edge, layoutChart } from '../../shared/chartLayout.ts';
import type { Card, Wire } from '../../shared/model.ts';
import type { Chart } from '../../shared/myraReply.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { parentFirst } from '../../shared/wireKind.ts';
import { inBranchOrder } from '../../shared/wireOrder.ts';
import { boxOf, nearestEmptySpot } from '../canvas/emptySpot.ts';
import { card } from '../model/boards.ts';
import { GLASS_PAD } from '../wireframe/sectionPad.ts';

type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };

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
  /** Records that the reply made or moved a card. */
  touch: (id: string) => void;
};

// From the top of a Big title to the top of the chart under it: the distance the starter boards keep.
const TITLE_ABOVE = 100;

export function drawCharts(charts: readonly Chart[], room: ChartRoom) {
  for (const chart of charts) drawChart(chart, room);
}

// The cards of a chart that exist and may be moved, once each, in her order. On a process board a step in a section is in
// a person's lane, which a chart would take it out of, so it stays where it is.
function cardsOf(chart: Chart, room: ChartRoom): Card[] {
  const lanes = room.process ? room.b.cards.filter(c => c.type === 'section') : [],
    seen = new Set<string>();
  return chart.cards.flatMap(end => {
    const id = room.endOf(end),
      c = id === undefined || seen.has(id) ? undefined : room.b.cards.find(x => x.id === id);
    if (!c || !room.free(c) || (room.was.has(c.id) && lanes.some(s => sitsIn(s, c)))) return [];
    seen.add(c.id);
    return [c];
  });
}

// The wires among a chart's cards as the layout reads them: from the card that comes first or sits above. A tree reads a
// Hierarchy wire from its parent, as she does, and leaves a dashed wire out where its card has a solid one, since a dotted
// line to a manager deeper than the real one would otherwise make that the parent. A card whose only wire is dashed, a
// role not filled yet, still hangs from it. A card's branches keep the order they sit in.
function edgesOf(wires: readonly Wire[], shape: Chart['shape'], placeOf: (id: string) => Point | undefined): Edge[] {
  const listed = wires.map(w => parentFirst(w, placeOf)),
    hasSolid = new Set(listed.filter(l => !l.wire.dash).map(l => l.b)),
    kept = shape === 'tree' ? listed.filter(l => !l.wire.dash || !hasSolid.has(l.b)) : listed;
  return inBranchOrder(
    kept.map(l => ({ a: l.a, b: l.b })),
    placeOf,
  );
}

type Frame = { side: number; top: number; title: number };

const overlaps = (p: Box, q: Box) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

// Where the chart's top left goes: where its cards were when some already were on the board and the chart with its frame
// (the section's room round it, or the Big title above it) is clear of every other card there, or else the empty spot nearest
// there, or nearest the view when none of its cards were on the board. A section that holds a card of the chart frames it or
// groups it, so it is not in the way.
function topLeft(cards: readonly Card[], block: { w: number; h: number }, frame: Frame, room: ChartRoom): Point {
  const ids = new Set(cards.map(c => c.id)),
    old = cards.filter(c => room.was.has(c.id)),
    around = room.b.cards.filter(c => !ids.has(c.id) && !(c.type === 'section' && old.some(o => sitsIn(c, o)))),
    size = { w: block.w + frame.side * 2, h: block.h + frame.title + frame.top + frame.side };
  let near = room.open;
  if (old.length) {
    const { x, y } = boxOf(old),
      at = { x: Math.round(x), y: Math.round(y) },
      framed = { x: at.x - frame.side, y: at.y - frame.title - frame.top, ...size };
    if (!around.some(o => overlaps(framed, o))) return at;
    near = { x: framed.x + size.w / 2, y: framed.y + size.h / 2 };
  }
  const spot = nearestEmptySpot(size, near, around);
  return { x: Math.round(spot.x + frame.side), y: Math.round(spot.y + frame.title + frame.top) };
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

function drawChart(chart: Chart, room: ChartRoom) {
  const { b } = room,
    cards = cardsOf(chart, room);
  if (cards.length < 2) return;
  const byId = new Map(cards.map(c => [c.id, c])),
    placeOf = (id: string) => (room.was.has(id) ? byId.get(id) : undefined),
    wires = b.wires.filter(w => byId.has(w.a) && byId.has(w.b)),
    spots = layoutChart(cards, edgesOf(wires, chart.shape, placeOf), chart.shape),
    at = (c: Card) => spots.get(c.id) ?? { x: 0, y: 0 },
    block = { w: Math.max(...cards.map(c => at(c).x + c.w)), h: Math.max(...cards.map(c => at(c).y + c.h)) };
  const name = chart.name?.trim(),
    frame: Frame = {
      side: name && !room.process ? GLASS_PAD.side : 0,
      top: name && !room.process ? GLASS_PAD.top : 0,
      title: name && room.process ? TITLE_ABOVE : 0,
    },
    origin = topLeft(cards, block, frame, room);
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
  if (!name) return;
  if (room.process) {
    const title = card('bigTitle', { x: origin.x, y: origin.y - TITLE_ABOVE, text: name });
    b.cards.push(title);
    room.touch(title.id);
    return;
  }
  // first in the stack, so it is behind everything it holds
  const section = card('section', {
    x: origin.x - frame.side,
    y: origin.y - frame.top,
    w: block.w + frame.side * 2,
    h: block.h + frame.top + frame.side,
    r: 0,
    name,
    color: 'white',
  });
  b.cards.unshift(section);
  room.touch(section.id);
}
