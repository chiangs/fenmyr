// What frames a chart of hers (#464) and where the chart goes: the section round it, or on a process board the Big title above
// it, the one it already has when its cards were drawn as a chart before, and the room for it clear of the other cards. Swim
// lanes are their own sections, so what frames them is the Big title above, on any board.
import type { Card, CardOf } from '../../shared/model.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { boxOf, nearestEmptySpot } from '../canvas/emptySpot.ts';
import { card } from '../model/boards.ts';
import { GLASS_PAD } from '../wireframe/sectionPad.ts';
import type { ChartRoom } from './chart.ts';

type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };
type Section = CardOf<'section'>;
type Title = CardOf<'bigTitle'>;

// From the top of a Big title to the top of the chart under it: the distance the starter boards keep.
const TITLE_ABOVE = 100;

/** The room a chart keeps round its cards: a section's sides and the tab on top, or the Big title above. */
type Frame = { side: number; top: number; title: number };

/** `home`: the section, or `title`: the Big title, that frames the chart already and is moved with it, not added again. */
export type Framing = {
  name: string | undefined;
  frame: Frame;
  home: Section | undefined;
  title: Title | undefined;
};

// The section that frames the chart already: the smallest that holds two or more of its old cards (the one, when only one
// was on the board) and nothing else. A card the person added beside it and asked her to put in the chart sits outside it,
// so it doesn't need all of them. One that holds more than the chart is the person's own.
function homeOf(old: readonly Card[], ids: ReadonlySet<string>, room: ChartRoom): Section | undefined {
  const least = Math.min(2, old.length);
  if (!least) return undefined;
  return room.b.cards
    .filter(
      (s): s is Section =>
        s.type === 'section' &&
        s.look !== 'sketch' &&
        room.free(s) &&
        old.filter(c => sitsIn(s, c)).length >= least &&
        !room.b.cards.some(c => c !== s && !ids.has(c.id) && sitsIn(s, c)),
    )
    .toSorted((p, q) => p.w * p.h - q.w * q.h)[0];
}

// The Big title of that name nearest where this chart's title would go, which an earlier drawing of the chart made
function titleOf(name: string, old: readonly Card[], room: ChartRoom): Title | undefined {
  const { x, y } = boxOf(old),
    away = (t: Title) => Math.hypot(t.x - x, t.y - (y - TITLE_ABOVE));
  return room.b.cards
    .filter(
      (c): c is Title =>
        c.type === 'bigTitle' && (c.text ?? '').trim().toLowerCase() === name.toLowerCase() && room.free(c),
    )
    .toSorted((p, q) => away(p) - away(q))[0];
}

/** What a chart of these cards is framed with. Cards that were on the board and sit in a section of their own keep it, and a
 *  name given to a chart on a process board is the Big title that is there already, if one has it. The lanes of a swim-lane
 *  chart are sections whatever the board, each with the room a section keeps, and the name is a Big title above them all,
 *  so `lanes` sets the title as a process board does and the room as another board does, and makes no section round them. */
export function framingOf(
  name: string | undefined,
  old: readonly Card[],
  ids: ReadonlySet<string>,
  room: ChartRoom,
  lanes = false,
): Framing {
  const titled = room.process || lanes,
    home = titled ? undefined : homeOf(old, ids, room),
    title = titled && name && old.length ? titleOf(name, old, room) : undefined,
    glass = lanes || (!room.process && (!!name || !!home));
  return {
    name,
    home,
    title,
    frame: {
      side: glass ? GLASS_PAD.side : 0,
      top: glass ? GLASS_PAD.top : 0,
      title: titled && name ? TITLE_ABOVE : 0,
    },
  };
}

const overlaps = (p: Box, q: Box) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

// How many times the laid-out chart, across and down, the box round its old cards may be before the cards count as scattered
const SCATTERED = 2;

/** Where the chart's top left goes: where its cards were when some already were on the board and the chart with its frame is
 *  clear of every other card there, or else the empty spot nearest there, or nearest the view when none of its cards were on
 *  the board. A section that holds a card of the chart frames it or groups it, so it is not in the way. Cards spread over
 *  more than twice the chart both across and down have a top left that is an empty corner of the board, with no card of
 *  theirs near it, so the chart goes on the middle of where they were instead. One spread in a single direction has the
 *  corner on its own cards, as a row of steps tidied or a staircase of them does, and keeps it. A chart that makes its own
 *  sections names them in `ownSections`, and then only those are out of the way: a section of a person's that holds one of
 *  its cards, a step it moves out of, is as much in the way as any other. */
export function topLeft(
  cards: readonly Card[],
  block: { w: number; h: number },
  { frame, title }: Framing,
  room: ChartRoom,
  ownSections?: ReadonlySet<string>,
): Point {
  const ids = new Set([...cards.map(c => c.id), ...(title ? [title.id] : [])]),
    old = cards.filter(c => room.was.has(c.id)),
    out = (c: Card) => (ownSections ? ownSections.has(c.id) : c.type === 'section' && old.some(o => sitsIn(c, o))),
    around = room.b.cards.filter(c => !ids.has(c.id) && !out(c)),
    size = { w: block.w + frame.side * 2, h: block.h + frame.title + frame.top + frame.side };
  let near = room.open;
  if (old.length) {
    const was = boxOf(old),
      scattered = was.w > block.w * SCATTERED && was.h > block.h * SCATTERED,
      at = {
        x: Math.round(was.x + (scattered ? (was.w - block.w) / 2 : 0)),
        y: Math.round(was.y + (scattered ? (was.h - block.h) / 2 : 0)),
      },
      framed = { x: at.x - frame.side, y: at.y - frame.title - frame.top, ...size };
    if (!around.some(o => overlaps(framed, o))) return at;
    near = { x: framed.x + size.w / 2, y: framed.y + size.h / 2 };
  }
  const spot = nearestEmptySpot(size, near, around);
  return { x: Math.round(spot.x + frame.side), y: Math.round(spot.y + frame.title + frame.top) };
}

/** Puts the Big title above a chart whose top left is `origin`, level with the left edge of what frames it: the one it has,
 *  moved, or one made, when it has a name. */
export function putTitle({ name, frame, title }: Framing, origin: Point, room: ChartRoom) {
  if (!name) return;
  const at = { x: origin.x - frame.side, y: origin.y - frame.top - TITLE_ABOVE },
    made = title ?? card('bigTitle', { ...at, text: name });
  if (title) Object.assign(title, at);
  else room.b.cards.push(made);
  room.touch(made.id);
}

/** Puts the frame round a chart whose top left is `origin`: its section or Big title, moved and sized for the chart (and
 *  named, when it is given a name) if it has one, and made when it has none and has a name. */
export function putFrame(framing: Framing, origin: Point, block: { w: number; h: number }, room: ChartRoom) {
  const { name, frame, home } = framing;
  if (room.process) {
    putTitle(framing, origin, room);
    return;
  }
  const rect = {
    x: origin.x - frame.side,
    y: origin.y - frame.top,
    w: block.w + frame.side * 2,
    h: block.h + frame.top + frame.side,
  };
  if (home) {
    Object.assign(home, rect);
    if (name) home.name = name;
    room.touch(home.id);
  } else if (name) {
    // first in the stack, so it is behind everything it holds
    const section = card('section', { ...rect, r: 0, name, color: 'white' });
    room.b.cards.unshift(section);
    room.touch(section.id);
  }
}
