// Her swim lanes (#464): a chart of lanes, each a person or team with their steps, drawn as a section for each lane named
// for them, with the steps inside in columns that follow the flow across all of them, and the chart's name as a Big title
// above the lanes. Steps on the board already are moved into the lane she names them in, since that is what naming it says.
import { layoutLanes } from '../../shared/laneLayout.ts';
import type { Card, CardOf } from '../../shared/model.ts';
import type { Chart } from '../../shared/myraReply.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { card } from '../model/boards.ts';
import { GLASS_PAD } from '../wireframe/sectionPad.ts';
import type { ChartRoom } from './chart.ts';
import { edgesOf, straighten } from './chartEdges.ts';
import { framingOf, putTitle, topLeft } from './chartFrame.ts';

type Lanes = Extract<Chart, { shape: 'lanes' }>;
type Section = CardOf<'section'>;

// The colours new lanes go through, top to bottom, as the Swim lanes starter has its first three
const LANE_COLOURS = ['sky', 'butter', 'mint', 'lilac', 'peach', 'pink'];

// The cards of each lane that exist and may be moved, once each across the chart in her order, so a card two lanes list
// stays in the first. A section is never a step. Unlike a flow on a process board, where a step stays in its lane, a step
// that is in one already moves to the lane she lists it in.
function cardsOf(chart: Lanes, room: ChartRoom, drawn: ReadonlySet<string>): Card[][] {
  const seen = new Set(drawn);
  return chart.lanes.map(lane =>
    lane.cards.flatMap(end => {
      const id = room.endOf(end),
        c = id === undefined || seen.has(id) ? undefined : room.b.cards.find(x => x.id === id);
      if (!c || c.type === 'section' || !room.free(c)) return [];
      seen.add(c.id);
      return [c];
    }),
  );
}

// The section a lane was drawn as before: one of its name, not taken by another lane, that holds a card of the lane that was
// on the board and nothing but cards of the chart. One that holds more is the person's own.
function homeOf(
  name: string,
  old: readonly Card[],
  ids: ReadonlySet<string>,
  taken: Set<Section>,
  room: ChartRoom,
): Section | undefined {
  const home = room.b.cards.find(
    (s): s is Section =>
      s.type === 'section' &&
      s.look !== 'sketch' &&
      !taken.has(s) &&
      room.free(s) &&
      (s.name ?? '').trim().toLowerCase() === name.toLowerCase() &&
      old.some(c => sitsIn(s, c)) &&
      !room.b.cards.some(c => c !== s && !ids.has(c.id) && sitsIn(s, c)),
  );
  if (home) taken.add(home);
  return home;
}

/** Draws the lanes, and returns the ids of the cards it laid out: none when fewer than two are left to make a chart. Each
 *  lane's section holds its steps and is named for it, the one it was drawn as before when it has one, or else a new one
 *  behind them. All are as wide as the chart, one under the next, and the chart goes where a flow of its cards would. */
export function drawLanes(chart: Lanes, room: ChartRoom, drawn: ReadonlySet<string>): string[] {
  const { b } = room,
    lanes = cardsOf(chart, room, drawn),
    cards = lanes.flat();
  if (cards.length < 2) return [];
  const byId = new Map(cards.map(c => [c.id, c])),
    placeOf = (id: string) => (room.was.has(id) ? byId.get(id) : undefined),
    wires = b.wires.filter(w => byId.has(w.a) && byId.has(w.b)),
    laid = layoutLanes(
      lanes.map(l => ({ cards: l })),
      edgesOf(wires, 'flow', room, placeOf),
      GLASS_PAD,
    ),
    at = (c: Card) => laid.spots.get(c.id) ?? { x: 0, y: 0 },
    block = { w: Math.max(...cards.map(c => at(c).x + c.w)), h: Math.max(...cards.map(c => at(c).y + c.h)) };
  const was = cards.filter(c => room.was.has(c.id)),
    ids = new Set(byId.keys()),
    framing = framingOf(chart.name?.trim(), was, ids, room, true),
    origin = topLeft(cards, block, framing, room);
  // found before the cards move, since what a section holds is where its cards are
  const taken = new Set<Section>(),
    homes = laid.lanes.map(l =>
      homeOf(
        (chart.lanes[l.lane]?.name ?? '').trim(),
        (lanes[l.lane] ?? []).filter(c => room.was.has(c.id)),
        ids,
        taken,
        room,
      ),
    );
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
  putTitle(framing, origin, room);

  const made: Section[] = [];
  for (const [i, l] of laid.lanes.entries()) {
    const name = (chart.lanes[l.lane]?.name ?? '').trim(),
      rect = { x: origin.x + l.x, y: origin.y + l.y, w: l.w, h: l.h },
      home = homes[i];
    if (home) {
      Object.assign(home, rect, { name });
      room.touch(home.id);
    } else {
      made.push(card('section', { ...rect, r: 0, name, color: LANE_COLOURS[i % LANE_COLOURS.length] ?? 'white' }));
    }
  }
  // first in the stack, so each is behind the steps it holds, and in the order the lanes were drawn
  b.cards.unshift(...made);
  for (const s of made) room.touch(s.id);
  return cards.map(c => c.id);
}
