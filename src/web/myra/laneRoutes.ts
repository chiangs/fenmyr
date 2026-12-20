// Where the wires between swim lanes run so that none goes through a card (#464). A wire from one lane to another is drawn
// between its cards in a line, which meets the cards of the lanes between whenever the work skips a lane or a column. Such a
// wire is given square corners and a bar that sits clear of every card: level between two lanes, or when that meets a card or
// has no room for the words, upright between two columns. It reads no board and draws nothing, so Node tests it, and the
// route is the one the canvas draws (`angledRoute`).
import type { Wire } from '../../shared/model.ts';
import { angledRoute, legsOf, turnFor } from '../canvas/wireRoute.ts';

type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };
type Pin = { u: number; v: number };
type Axis = 'v' | 'h';

/** How an angled wire is set to run clear: the pins that make it leave one side of its card and enter the other's, none for
 *  a wire whose ends face up and down, and where its middle segment sits, as `Wire.turn` has it. A pin follows its card when
 *  the person drags it, so a wire with pins goes back through both cards once its target is dragged under or behind its
 *  source; one with none leaves whichever sides face each other, and so a wire is given pins only when no level bar is clear. */
export type Run = { pa: Pin | undefined; pb: Pin | undefined; turn: number };

// how far a line keeps from a card, which has a shadow
const SLACK = 4;
// how tall the words on a wire are, and so how much room a level bar needs between two lanes to carry them
const WORDS_HIGH = 20;
const MIDDLE = 0.5;
const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2 });
const centre = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

// whether the segment from p to q goes through the inside of a box (the clip of Liang and Barsky), which a segment along its
// edge does not
function cuts(p: Point, q: Point, r: Box): boolean {
  const dx = q.x - p.x,
    dy = q.y - p.y;
  let from = 0,
    to = 1;
  for (const [step, room] of [
    [-dx, p.x - r.x],
    [dx, r.x + r.w - p.x],
    [-dy, p.y - r.y],
    [dy, r.y + r.h - p.y],
  ] as const) {
    if (step === 0) {
      if (room <= 0) return false;
    } else if (step < 0) from = Math.max(from, room / step);
    else to = Math.min(to, room / step);
  }
  return to - from > 0.001;
}

/** Whether a line through these points goes through the inside of a box. */
export const through = (pts: readonly Point[], box: Box): boolean =>
  pts.slice(1).some((q, i) => {
    const p = pts[i];
    return p !== undefined && cuts(p, q, box);
  });

// The stretches along one axis that no card covers, from the first card to the last, as the middles to put a bar on and how
// wide each is.
function gapsOf(spans: readonly [number, number][]): Gap[] {
  const sorted = spans.toSorted((p, q) => p[0] - q[0]),
    gaps: Gap[] = [];
  let end = sorted[0]?.[1] ?? 0;
  for (const [lo, hi] of sorted) {
    if (lo > end) gaps.push({ at: (end + lo) / 2, wide: lo - end });
    end = Math.max(end, hi);
  }
  return gaps;
}

// The bars to try, the one nearest the card the wire goes to first and the one nearest the card it leaves second, then the
// rest from the target back, so a wire drops in just before the card it reaches, or just after the card it leaves.
function barsFrom(at: readonly number[], towardEnd: boolean): number[] {
  const near = at.toSorted((p, q) => (towardEnd ? q - p : p - q)),
    last = near.pop();
  return last === undefined ? [] : [...near.slice(0, 1), last, ...near.slice(1)];
}

type Gap = { at: number; wide: number };

// The run of a wire from a to b that keeps clear of every other card, by the first bar that does of those given, or none.
// `axis`: which way its ends face, 'h' for a wire that runs out of the side of a card and 'v' for one out of the bottom or top.
// `words`: how wide the words on it are, when the bar has to be the segment that carries them, which is the longest.
function clearRun(
  a: Box,
  b: Box,
  others: readonly Box[],
  pins: [Pin, Pin] | [],
  axis: Axis,
  bars: readonly number[],
  words = 0,
) {
  const [pa, pb] = pins,
    base = angledRoute(a, b, pa, pb, MIDDLE);
  if (base.axis !== axis) return undefined;
  for (const bar of bars) {
    const turn = turnFor(axis, base.p0, base.p2, bar);
    if (turn === undefined) continue;
    const { pts } = angledRoute(a, b, pa, pb, turn),
      [longest] = legsOf(pts);
    if (words > 0 && (longest?.from.y !== longest?.to.y || (longest?.len ?? 0) < words)) continue;
    if (!others.some(o => through(pts, grow(o, SLACK)))) return { pa, pb, turn };
  }
  return undefined;
}

// The run of a wire between lanes that goes through a card: out of the bottom or top and into the other, with the bar level
// between two lanes, which has no pins to hold it when a card is dragged; or when that meets a card, or the words do not fit
// on it, out of the side that faces the card it goes to and into the side that faces back, with the bar upright in a gap
// between two columns that the words fit in; or else the level bar whatever the words are.
function runFor(a: Box, b: Box, others: readonly Box[], across: readonly Gap[], down: readonly Gap[], room: number) {
  const { p0, p2 } = angledRoute(a, b, undefined, undefined, MIDDLE),
    between = down.filter(g => g.at >= Math.min(p0.y, p2.y) && g.at <= Math.max(p0.y, p2.y)),
    levels = (high: number) =>
      barsFrom(
        between.filter(g => g.wide >= high).map(g => g.at),
        p2.y > p0.y,
      ),
    level = clearRun(a, b, others, [], 'v', levels(room ? WORDS_HIGH + SLACK * 2 : 0), room);
  if (level) return level;
  const forward = b.x >= a.x + a.w,
    backward = b.x + b.w <= a.x,
    [from, to] = forward ? [a.x + a.w, b.x] : [b.x + b.w, a.x],
    columns = across.filter(g => g.wide >= room && g.at >= from && g.at <= to).map(g => g.at);
  if (forward) {
    const run = clearRun(
      a,
      b,
      others,
      [
        { u: 1, v: MIDDLE },
        { u: 0, v: MIDDLE },
      ],
      'h',
      barsFrom(columns, true),
    );
    if (run) return run;
  } else if (backward) {
    const run = clearRun(
      a,
      b,
      others,
      [
        { u: 0, v: MIDDLE },
        { u: 1, v: MIDDLE },
      ],
      'h',
      barsFrom(columns, false),
    );
    if (run) return run;
  }
  return clearRun(a, b, others, [], 'v', levels(0));
}

/** The runs of the wires that go through a card, by the wire's id. `boxes`: where each card is, `laneOf`: its lane, `wires`: the
 *  wires to look at, as they are drawn (a wire with no pins or turn of its own is drawn straight, or with square corners
 *  from the middle when it has them), and `wide`: how wide a gap must be for the words on a wire, 0 when it has none. Only a
 *  wire between lanes is looked at, since the layout keeps a wire in its lane clear itself. A wire none of its routes keeps
 *  clear of every card is left out, and draws as it was. */
export function runsAround(
  boxes: ReadonlyMap<string, Box>,
  laneOf: ReadonlyMap<string, number>,
  wires: readonly Wire[],
  wide: (w: Wire) => number,
): Map<string, Run> {
  const all = [...boxes.values()],
    across = gapsOf(all.map(b => [b.x, b.x + b.w])),
    down = gapsOf(all.map(b => [b.y, b.y + b.h])),
    runs = new Map<string, Run>();
  for (const w of wires) {
    const a = boxes.get(w.a),
      b = boxes.get(w.b);
    if (!a || !b || laneOf.get(w.a) === laneOf.get(w.b)) continue;
    const others = all.filter(o => o !== a && o !== b),
      drawn = w.angled ? angledRoute(a, b, w.pa, w.pb, w.turn ?? MIDDLE).pts : [centre(a), centre(b)];
    if (!others.some(o => through(drawn, o))) continue;
    const run = runFor(a, b, others, across, down, Math.max(0, wide(w)));
    if (run) runs.set(w.id, run);
  }
  return runs;
}
