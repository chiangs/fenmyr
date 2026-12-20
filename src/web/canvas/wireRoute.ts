// The route of an angled wire: square corners, only horizontal and vertical segments. Plain geometry on boxes, so a Node
// test can run it; wires.ts measures the cards, draws what comes back and finds the words on it.
type Point = { x: number; y: number };
type Box = { x: number; y: number; w: number; h: number };
type Pin = { u: number; v: number };
export type Axis = 'v' | 'h';
type Side = 'l' | 'r' | 't' | 'b';

/** pts: a Z of 4 points when both ends run along one axis (axis says which, 'v' for ends that face up and down), or an L
 *  of 3 when they run along different ones (axis is null). p0 and p2 are its ends, the first and last of pts. handle: the
 *  middle of a Z's middle segment, or an L's corner, and n the unit normal of the segment it sits on. Only which line n
 *  lies along matters, not which way it points. */
export type Route = { pts: Point[]; axis: Axis | null; p0: Point; p2: Point; handle: Point; n: Point };

// how far a line's end stands off its card
const OUTSET = 6;

const centreOf = (c: Box): Point => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 });
const axisOf = (s: Side): Axis => (s === 'l' || s === 'r' ? 'h' : 'v');
// the unit normal of a segment that runs along an axis
const across = (axis: Axis): Point => (axis === 'v' ? { x: 1, y: 0 } : { x: 0, y: 1 });
const length = (p: Point, q: Point) => Math.hypot(q.x - p.x, q.y - p.y);

// the side of its card a pin is nearest, as pinAt chooses it
function sideOf(p: Pin): Side {
  const away: [Side, number][] = [
    ['l', p.u],
    ['r', 1 - p.u],
    ['t', p.v],
    ['b', 1 - p.v],
  ];
  return away.reduce((best, d) => (d[1] < best[1] ? d : best))[0];
}

/** A pinned line end: a spot on the card's edge, kept as a fraction of its width and height, so it follows the card when
 *  it moves or resizes, standing off the card where it is on the edge. */
export function pinPoint(c: Box, p: Pin): Point {
  const x = c.x + p.u * c.w,
    y = c.y + p.v * c.h;
  return { x: x + (p.u <= 0 ? -OUTSET : p.u >= 1 ? OUTSET : 0), y: y + (p.v <= 0 ? -OUTSET : p.v >= 1 ? OUTSET : 0) };
}

// the middle of the side of a card that faces a point, along an axis
function facing(c: Box, axis: Axis, toward: Point): Point {
  const m = centreOf(c);
  return axis === 'v'
    ? { x: m.x, y: toward.y > m.y ? c.y + c.h + OUTSET : c.y - OUTSET }
    : { x: toward.x > m.x ? c.x + c.w + OUTSET : c.x - OUTSET, y: m.y };
}

/** The line from card a to card b. An end pinned to a card's edge leaves straight out from that side. An end with no pin
 *  sits on the middle of the side that faces the other end, or on the side of the pinned end it faces. It runs top to
 *  bottom whenever one card is more than the two outsets above the other, so the outer children of a wide chart still
 *  leave their parent's bottom, and side to side only when the cards overlap vertically. Two ends on one axis make a Z,
 *  whose middle segment sits turn of the way from a to b (0 at a, 1 at b), so wires that leave one card level share one
 *  bar. Ends on two axes make an L, and turn is ignored. */
export function angledRoute(a: Box, b: Box, pa: Pin | undefined, pb: Pin | undefined, turn: number): Route {
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h)),
    gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)),
    free: Axis = gapY > 2 * OUTSET ? 'v' : gapX > 2 * OUTSET ? 'h' : gapY >= gapX ? 'v' : 'h',
    sa = pa && sideOf(pa),
    sb = pb && sideOf(pb),
    axisA = sa ? axisOf(sa) : sb ? axisOf(sb) : free,
    axisB = sb ? axisOf(sb) : axisA,
    pinA = pa && pinPoint(a, pa),
    pinB = pb && pinPoint(b, pb),
    p0 = pinA ?? facing(a, axisA, pinB ?? centreOf(b)),
    p2 = pinB ?? facing(b, axisB, pinA ?? centreOf(a));
  if (axisA !== axisB) {
    // a's line out meets b's line in
    const corner = axisA === 'v' ? { x: p0.x, y: p2.y } : { x: p2.x, y: p0.y },
      first = length(p0, corner) >= length(corner, p2);
    return { pts: [p0, corner, p2], axis: null, p0, p2, handle: corner, n: across(first ? axisA : axisB) };
  }
  const bar = axisA === 'v' ? p0.y + turn * (p2.y - p0.y) : p0.x + turn * (p2.x - p0.x),
    p1 = axisA === 'v' ? { x: p0.x, y: bar } : { x: bar, y: p0.y },
    p3 = axisA === 'v' ? { x: p2.x, y: bar } : { x: bar, y: p2.y };
  // a Z keeps its four points when its ends are lined up, so its handle and its words are found the same way
  return {
    pts: [p0, p1, p3, p2],
    axis: axisA,
    p0,
    p2,
    handle: { x: (p1.x + p3.x) / 2, y: (p1.y + p3.y) / 2 },
    n: across(axisA === 'v' ? 'h' : 'v'),
  };
}

/** The turn that puts a Z's bar on a line: the line's y for ends that run top to bottom, its x for ends that run sideways,
 *  as the fraction of the way from p0 to p2, kept from 0 to 1 and rounded to three places. Undefined when the ends are
 *  less than 1 px apart along the axis, where no turn moves the bar. */
export function turnFor(axis: Axis, p0: Point, p2: Point, line: number): number | undefined {
  const from = axis === 'v' ? p0.y : p0.x,
    run = (axis === 'v' ? p2.y : p2.x) - from;
  if (Math.abs(run) < 1) return undefined;
  return Math.round(Math.max(0, Math.min(1, (line - from) / run)) * 1000) / 1000;
}

/** A segment of a route: its middle and length, and its two ends. */
export type Leg = { x: number; y: number; len: number; from: Point; to: Point };

/** The segments of a route that have any length, longest first, the first of equals first. */
export function legsOf(pts: Point[]): Leg[] {
  return pts
    .flatMap((p, i) => {
      const q = pts[i + 1];
      return q && length(p, q) > 0
        ? [{ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, len: length(p, q), from: p, to: q }]
        : [];
    })
    .toSorted((a, b) => b.len - a.len);
}

/** The middle of the longest segment of a route, and how long it is. The first of equals wins. */
export function longestLeg(pts: Point[]): { x: number; y: number; len: number } {
  const [best] = legsOf(pts);
  return best ? { x: best.x, y: best.y, len: best.len } : { x: pts[0]?.x ?? 0, y: pts[0]?.y ?? 0, len: 0 };
}

// A segment runs along a level line (a y) or an upright one (an x), whichever way it goes the most
const isLevel = (leg: Leg) => Math.abs(leg.to.x - leg.from.x) >= Math.abs(leg.to.y - leg.from.y);

/** How big the words on a wire are when shown whole, as the box they are drawn in. */
export type Words = { w: number; h: number };

/** Where words are on the segments of the wires drawn so far, kept by the line each segment lies along, so the next wire's
 *  words need look only at those on its own line and not at every wire before it. A line is kept under its whole number,
 *  and one within a pixel is under the number before or after. */
export type Taken = { level: Map<number, Mark[]>; upright: Map<number, Mark[]> };
// the line a segment lies along, where along it the middle of the words is, and how far the words reach each way from there
type Mark = { line: number; at: number; reach: number };

export const newTaken = (): Taken => ({ level: new Map(), upright: new Map() });

// Words sit on the middle of a segment, centred on its line. Along a level one they reach half the width of their box, which
// is cut at the segment's length, as the page cuts words to the wire's length. Along an upright one they reach half its
// height: two boxes on one upright line cover each other as soon as their middles are less than a height apart.
const reachOf = (leg: Leg, level: boolean, words: Words) => (level ? Math.min(leg.len, words.w) : words.h) / 2;

/** Marks a segment as one that words are on. */
export function takeLeg(taken: Taken, leg: Leg, words: Words) {
  const level = isLevel(leg),
    line = level ? leg.y : leg.x,
    lines = level ? taken.level : taken.upright,
    key = Math.round(line),
    mark = { line, at: level ? leg.x : leg.y, reach: reachOf(leg, level, words) },
    here = lines.get(key);
  if (here) here.push(mark);
  else lines.set(key, [mark]);
}

// whether words on a segment would sit on taken ones: another segment lies along its line, within a pixel, and its words
// are close enough along it for the two boxes to touch
function crowded(taken: Taken, leg: Leg, words: Words): boolean {
  const level = isLevel(leg),
    line = level ? leg.y : leg.x,
    at = level ? leg.x : leg.y,
    reach = reachOf(leg, level, words),
    lines = level ? taken.level : taken.upright,
    key = Math.round(line);
  for (let near = key - 1; near <= key + 1; near++) {
    const here = lines.get(near);
    if (here)
      for (const t of here) if (Math.abs(t.line - line) <= 1 && Math.abs(t.at - at) < t.reach + reach) return true;
  }
  return false;
}

/** The longest segment of a route that words of the size `words` would not sit on `taken` ones on, or the longest when every
 *  one is crowded. Wires that leave one card at one point share the start of their first segment, so words on it would sit
 *  on each other's, and a straight wire's first segment lies along the start of an angled wire's. Words a long way along a
 *  line from those of another wire do not crowd them, so they stay where they are when the wire moves a pixel. */
export function freeLeg(pts: Point[], words: Words, taken: Taken = newTaken()): Leg | undefined {
  const legs = legsOf(pts);
  return legs.find(l => !crowded(taken, l, words)) ?? legs[0];
}

/** The first point of a path that isn't its tip: where an arrowhead at the tip comes from. A turn of 0 or 1 puts a corner
 *  on an end, so the next point along may be the tip itself. */
export const awayFrom = (tip: Point, path: Point[]): Point => path.find(p => p.x !== tip.x || p.y !== tip.y) ?? tip;
