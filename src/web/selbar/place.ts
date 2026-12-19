// Where a context bar goes, as plain geometry: it imports nothing, so tests/barPlace.ts runs it in Node.

/** Stage pixels. */
export type Box = { l: number; t: number; r: number; b: number };
export type Size = { w: number; h: number };
export type Side = 'above' | 'below' | 'left' | 'right';
/**
 * What the bar sits beside, and the side it would rather be on. A connector's box is a point: the curve's midpoint.
 * whole: the box an above or below fallback must clear when it is bigger than box, a wire's whole route, so a bar that
 * can't sit beside its middle never covers its ends.
 */
export type Anchor = { box: Box; prefer: Side; whole?: Box };
/** The bar's top-left, the side it ended on, and the edge of the free view holding it when neither side had room. */
export type Placement = { x: number; y: number; side: Side; stuck: 'top' | 'bottom' | null };

export const GAP = 12;

const OPPOSITE: Record<Side, Side> = { above: 'below', below: 'above', left: 'right', right: 'left' };
const upright = (s: Side) => s === 'above' || s === 'below';

// a bar longer than the room starts at its near edge
const slide = (v: number, lo: number, hi: number) => (hi < lo ? lo : Math.min(hi, Math.max(lo, v)));

function spot(side: Side, box: Box, frame: Box, { w, h }: Size) {
  const x = slide((box.l + box.r - w) / 2, frame.l, frame.r - w),
    y = slide((box.t + box.b - h) / 2, frame.t, frame.b - h);
  switch (side) {
    case 'above':
      return { x, y: box.t - GAP - h };
    case 'below':
      return { x, y: box.b + GAP };
    case 'left':
      return { x: box.l - GAP - w, y };
    case 'right':
      return { x: box.r + GAP, y };
    default: {
      const unknown: never = side;
      return unknown;
    }
  }
}

const fits = (side: Side, p: { x: number; y: number }, frame: Box, { w, h }: Size) =>
  upright(side) ? p.y >= frame.t && p.y + h <= frame.b : p.x >= frame.l && p.x + w <= frame.r;

/**
 * Tries the preferred side, then the opposite one; a bar that prefers the left or right then tries above and below,
 * clearing the anchor's whole box when it has one. The first that fits the free view along its own axis wins, slid
 * along the other axis to stay inside. When none fits, the bar is held at the top of the view (a tall selection, or
 * one above the view) or at its bottom (one below).
 */
export function place({ box, prefer, whole }: Anchor, frame: Box, size: Size): Placement {
  const sideways = !upright(prefer),
    tries: Side[] = sideways ? [prefer, OPPOSITE[prefer], 'above', 'below'] : [prefer, OPPOSITE[prefer]],
    around = (side: Side) => (sideways && upright(side) ? (whole ?? box) : box);
  for (const side of tries) {
    const p = spot(side, around(side), frame, size);
    if (fits(side, p, frame, size)) return { ...p, side, stuck: null };
  }
  const side = sideways ? 'above' : prefer,
    near = around(side),
    under = near.t - GAP > frame.b;
  return {
    x: spot(side, near, frame, size).x,
    y: under ? Math.max(frame.t, frame.b - size.h) : frame.t,
    side,
    stuck: under ? 'bottom' : 'top',
  };
}

/** Where the Pieces picker docks, and how big it is. Beside its screen when the free view keeps at least the picker's
 *  width of board beside it and the screen fits in what the picker leaves: 12 px left when there is room there, as
 *  screens are built left to right and the next one goes on the right, else 12 px right, else against the free view's
 *  edge on the side with more room, covering part of the screen, top-aligned with the screen and kept inside. Otherwise
 *  it is a sheet across the free view's bottom, at most half its height, as on a phone: a piece is as wide as its screen,
 *  so beside a screen wider than the room left, a new piece would land under the picker. A sheet is as wide as `fit`,
 *  the width its widest row of pieces needs, up to the free view, and centred under its screen's middle, kept inside
 *  the free view, so the pieces are under where they land. It is never narrower than the picker while the board has
 *  room: it then reaches over the widgets beside the free view. */
export function dockBeside(
  screen: Box,
  frame: Box,
  size: Size,
  board: { l: number; r: number },
  fit = Number.POSITIVE_INFINITY,
): { x: number; y: number; w: number; h: number; side: 'right' | 'left' | 'edge' | 'sheet' } {
  const fw = frame.r - frame.l;
  if (fw < size.w * 2 + GAP || screen.r - screen.l > fw - size.w - GAP) {
    const w = Math.min(Math.max(Math.min(fw, fit), size.w), board.r - board.l),
      h = Math.min(size.h, (frame.b - frame.t) / 2),
      x =
        w <= fw ? slide((screen.l + screen.r) / 2 - w / 2, frame.l, frame.r - w) : slide(frame.l, board.l, board.r - w);
    return { x, y: frame.b - h, w, h, side: 'sheet' };
  }
  const y = slide(screen.t, frame.t, frame.b - size.h),
    inside = (x: number) => x >= frame.l && x + size.w <= frame.r,
    right = screen.r + GAP,
    left = screen.l - GAP - size.w,
    dock = (x: number, side: 'right' | 'left' | 'edge') => ({ x, y, ...size, side });
  if (inside(left)) return dock(left, 'left');
  if (inside(right)) return dock(right, 'right');
  const far = frame.r - screen.r >= screen.l - frame.l ? frame.r - size.w : frame.l;
  return dock(slide(far, frame.l, frame.r - size.w), 'edge');
}
