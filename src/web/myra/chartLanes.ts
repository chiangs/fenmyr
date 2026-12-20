// Her swim lanes (#464): a chart of lanes, each a person or team with their steps, drawn as a section for each lane named
// for them, with the steps inside in columns that follow the flow across all of them, and the chart's name as a Big title
// above the lanes. Steps on the board already are moved into the lane she names them in, since that is what naming it says.
import { layoutLanes } from '../../shared/laneLayout.ts';
import type { Card, CardOf, Wire } from '../../shared/model.ts';
import type { Chart } from '../../shared/myraReply.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { removeCards } from '../../shared/removeCards.ts';
import { cleanLabel } from '../../shared/wireLabel.ts';
import { card } from '../model/boards.ts';
import { GLASS_PAD } from '../wireframe/sectionPad.ts';
import type { ChartRoom } from './chart.ts';
import { edgesOf, straighten } from './chartEdges.ts';
import { framingOf, putTitle, topLeft } from './chartFrame.ts';
import { runsAround } from './laneRoutes.ts';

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

// The sections that framed or grouped the chart's cards before and are none of its lanes now: a flow's section round them all,
// the section of a lane that was renamed or dropped. Each holds a card of the chart and nothing but cards of the chart, or
// sections that go with it, so left where it is it would sit under the new lanes with the same steps in both, and the process
// kit would read it as a person of its own. One that holds more, a card they hid in Layers included, is the person's own, and
// so is one they locked or drew a wire to, which would go with it.
function leftBehind(
  homes: readonly (Section | undefined)[],
  old: readonly Card[],
  ids: ReadonlySet<string>,
  room: ChartRoom,
): Section[] {
  let going = room.b.cards.filter(
    (s): s is Section =>
      s.type === 'section' &&
      s.look !== 'sketch' &&
      !s.locked &&
      !homes.includes(s) &&
      room.free(s) &&
      !room.b.wires.some(w => w.a === s.id || w.b === s.id) &&
      old.some(c => sitsIn(s, c)),
  );
  // a section round one that goes holds only what goes, so those that hold something else are taken out until none is
  for (let more = true; more; ) {
    const goes = new Set(going.map(s => s.id)),
      kept = going.filter(
        s =>
          !room.b.cards.some(c => c !== s && !ids.has(c.id) && !goes.has(c.id) && sitsIn(s, { ...c, hidden: false })),
      );
    more = kept.length < going.length;
    going = kept;
  }
  return going;
}

// The steps wired from one lane to the next that the chart lays out again, and that a wire she drew has not made already: her new
// wires, and the wires of cards that moved, which are drawn as new ones are, since what the person bent or pinned was set for
// the places the cards left. A wire between cards that stayed is as the person left it.
function relaid(wires: readonly Wire[], moved: ReadonlySet<string>, room: ChartRoom): Wire[] {
  return wires.flatMap(w => {
    if (!room.wasWires.has(w.id)) return [w];
    if (!room.was.has(w.a) || !room.was.has(w.b) || !(moved.has(w.a) || moved.has(w.b))) return [];
    const bare = { ...w };
    straighten(bare);
    return [bare];
  });
}

// How wide a gap between columns must be for the words on a wire: their width and the room their box keeps round them
const WORDS_PADDING = 16;

// How many times the lanes are laid out again for the room the words need on the wires that run round a card, which are found
// from where the cards go
const AGAIN = 2;

/** Draws the lanes, and returns the ids of the cards it laid out: none when fewer than two are left to make a chart. Each
 *  lane's section holds its steps and is named for it, the one it was drawn as before when it has one, or else a new one
 *  behind them. All are as wide as the chart, one under the next, and the chart goes where a flow of its cards would. The sections
 *  that framed the chart before and are none of its lanes are taken off the board in the same plan, so one Undo has them back.
 *  A wire from one lane to another that would go through a card of the lanes between has square corners and a bar that keeps
 *  clear of them (laneRoutes.ts), which it has only if it is new or its cards were moved. */
export function drawLanes(chart: Lanes, room: ChartRoom, drawn: ReadonlySet<string>): string[] {
  const { b } = room,
    lanes = cardsOf(chart, room, drawn),
    cards = lanes.flat();
  if (cards.length < 2) return [];
  const byId = new Map(cards.map(c => [c.id, c])),
    placeOf = (id: string) => (room.was.has(id) ? byId.get(id) : undefined),
    wires = b.wires.filter(w => byId.has(w.a) && byId.has(w.b)),
    laneOf = new Map(lanes.flatMap((l, i) => l.map(c => [c.id, i] as const))),
    was = cards.filter(c => room.was.has(c.id)),
    ids = new Set(byId.keys()),
    framing = framingOf(chart.name?.trim(), was, ids, room, true);
  // found before the cards move, since what a section holds is where its cards are
  const taken = new Set<Section>(),
    homes = lanes.map((l, i) =>
      l.length
        ? homeOf(
            (chart.lanes[i]?.name ?? '').trim(),
            l.filter(c => room.was.has(c.id)),
            ids,
            taken,
            room,
          )
        : undefined,
    ),
    stale = leftBehind(homes, was, ids, room),
    // the sections out of the way of the lanes are the ones that become them and the ones that go, not a person's own
    ownSections = new Set([...homes, ...stale].flatMap(s => (s ? [s.id] : [])));

  // where everything goes with these wires given square corners, and which cards that moves
  const layOut = (angled: ReadonlySet<string>) => {
    const laid = layoutLanes(
        lanes.map(l => ({ cards: l })),
        edgesOf(
          wires.map(w => (angled.has(w.id) ? { ...w, angled: true as const } : w)),
          'flow',
          room,
          placeOf,
        ),
        GLASS_PAD,
      ),
      at = (c: Card) => laid.spots.get(c.id) ?? { x: 0, y: 0 },
      block = { w: Math.max(...cards.map(c => at(c).x + c.w)), h: Math.max(...cards.map(c => at(c).y + c.h)) },
      origin = topLeft(cards, block, framing, room, ownSections),
      where = (c: Card) => ({ x: origin.x + at(c).x, y: origin.y + at(c).y }),
      moved = new Set(
        cards.filter(c => room.was.has(c.id) && (c.x !== where(c).x || c.y !== where(c).y)).map(c => c.id),
      );
    const runs = runsAround(
      new Map(cards.map(c => [c.id, { ...where(c), w: c.w, h: c.h }])),
      laneOf,
      relaid(wires, moved, room),
      w => {
        const words = cleanLabel(w.label);
        return words ? Math.ceil(room.measure(words)) + WORDS_PADDING : 0;
      },
    );
    return { laid, origin, where, moved, runs };
  };
  let angled: ReadonlySet<string> = new Set(),
    now = layOut(angled);
  for (let again = 0; again < AGAIN && [...now.runs.keys()].some(id => !angled.has(id)); again++) {
    angled = new Set([...angled, ...now.runs.keys()]);
    now = layOut(angled);
  }
  const { laid, origin, where, moved, runs } = now;

  for (const c of cards) {
    Object.assign(c, where(c));
    room.touch(c.id);
  }
  for (const w of wires)
    if (room.was.has(w.a) && room.was.has(w.b) && (moved.has(w.a) || moved.has(w.b))) straighten(w);
  for (const w of wires) {
    const run = runs.get(w.id);
    if (!run) continue;
    w.angled = true;
    w.turn = run.turn;
    if (run.pa && run.pb) Object.assign(w, { pa: run.pa, pb: run.pb });
    else {
      delete w.pa;
      delete w.pb;
    }
  }
  putTitle(framing, origin, room);
  if (stale.length)
    removeCards(
      b,
      stale.map(s => s.id),
      { respectLock: false },
    );

  const made: Section[] = [];
  for (const [i, l] of laid.lanes.entries()) {
    const name = (chart.lanes[l.lane]?.name ?? '').trim(),
      rect = { x: origin.x + l.x, y: origin.y + l.y, w: l.w, h: l.h },
      home = homes[l.lane];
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
