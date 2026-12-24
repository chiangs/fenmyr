// The outline of a selection bar of several rows: one panel with a straight left edge, whose right edge steps to the end of
// each row's controls, with a curve at every step. Plain arithmetic on the rows' widths, so tests/barOutline.ts runs it in
// Node; panel.ts measures the bar and draws it (and the look's shadow and glass along it).

/** A row of controls, the 6 px of panel above the first and below the last, and the 6 px between two rows, which belongs to
 *  both. web/style.css draws the bar so. */
export const ROW = 38;
export const EDGE = 6;
export const GAP = 6;

/** Two rows whose ends are closer than this line up at the wider one: a step of a few pixels is a flaw, not a shape. */
export const NEAR = 28;

/** An inner corner, where the panel turns in, is at most this round, whatever a bar's outer corners are. */
export const INNER = 16;

/** The height of a bar of this many rows, which rows.ts counts in the page's room. */
export const heightOf = (rows: number) => 2 * EDGE + rows * ROW + (rows - 1) * GAP;

/** One corner of the outline: where its two edges meet, and how far from there the curve starts along each. */
export type Corner = { x: number; y: number; r: number };

/** The widths with every pair of neighbours closer than NEAR lined up at the wider, until nothing changes. A row lined up
 *  with the one beside it may now be near the next, so a chain of rows each near the next all end where the widest does. */
export function lineUp(widths: readonly number[]): number[] {
  let w = [...widths];
  for (let again = true; again; ) {
    const next = w.map((v, i) =>
      Math.max(v, ...[w[i - 1], w[i + 1]].filter((o): o is number => o !== undefined && Math.abs(o - v) < NEAR)),
    );
    again = next.some((v, i) => v !== w[i]);
    w = next;
  }
  return w;
}

// The panel's corners clockwise from the top left, for the widths of the rows from the top down, as drawn: the straight left
// edge, the right edge along each row, and at a step two corners on the line between the rows. At a step the wider row keeps
// its 6 px of panel, so the line is on the narrower row's side of the gap: 6 px under the end of the upper row where it is
// the wider, on the lower row's own edge where that is.
function vertices(widths: readonly number[], height: number): [number, number][] {
  const w = lineUp(widths),
    first = w[0] ?? 0,
    last = w[w.length - 1] ?? 0,
    at: [number, number][] = [
      [0, 0],
      [first, 0],
    ];
  w.slice(1).forEach((next, j) => {
    const upper = w[j] ?? 0,
      end = EDGE + j * (ROW + GAP) + ROW,
      y = upper > next ? end + GAP : end;
    if (upper !== next) at.push([upper, y], [next, y]);
  });
  at.push([last, height], [0, height]);
  return at;
}

/** The outline's corners, each with its radius: an outer corner (where the panel turns away from its inside) has the radius
 *  of a one-row bar in the same look, an inner one at most INNER, and both are cut back, together, where an edge is too short
 *  for the two curves at its ends. */
export function corners(widths: readonly number[], height: number, radius: number): Corner[] {
  const at = vertices(widths, height),
    n = at.length,
    pt = (i: number): [number, number] => at[(i + n) % n] ?? [0, 0];
  // a clockwise outline turns right at an outer corner, which is a positive cross product with y pointing down
  const outer = (i: number) => {
    const [px, py] = pt(i - 1),
      [x, y] = pt(i),
      [nx, ny] = pt(i + 1);
    return (x - px) * (ny - y) - (y - py) * (nx - x) > 0;
  };
  const r = at.map((_, i) => (outer(i) ? radius : Math.min(radius, INNER)));
  at.forEach((_, i) => {
    const j = (i + 1) % n,
      [x, y] = pt(i),
      [nx, ny] = pt(j),
      edge = Math.hypot(nx - x, ny - y),
      both = (r[i] ?? 0) + (r[j] ?? 0);
    if (both > edge) {
      r[i] = ((r[i] ?? 0) * edge) / both;
      r[j] = ((r[j] ?? 0) * edge) / both;
    }
  });
  return at.map(([x, y], i) => ({ x, y, r: r[i] ?? 0 }));
}

const num = (v: number) => Math.round(v * 1000) / 1000;

// A squircle's corner (CSS corner-shape: squircle, the curve |x|^4 + |y|^4 = 1), from where it starts to where it ends, as
// short straight pieces: a path() has arcs but no curve of that shape, and 16 pieces are within a hundredth of a pixel of it
const SQUIRCLE_STEPS = 16;
function squircle(from: [number, number], corner: [number, number], to: [number, number]) {
  const c: [number, number] = [from[0] + to[0] - corner[0], from[1] + to[1] - corner[1]];
  let d = '';
  for (let k = 1; k <= SQUIRCLE_STEPS; k++) {
    const t = ((k / SQUIRCLE_STEPS) * Math.PI) / 2,
      f = Math.sqrt(Math.cos(t)),
      g = Math.sqrt(Math.sin(t));
    d += `L${num(c[0] + (from[0] - c[0]) * f + (to[0] - c[0]) * g)},${num(c[1] + (from[1] - c[1]) * f + (to[1] - c[1]) * g)}`;
  }
  return d;
}

/** The outline as the data of an SVG path, in px from the panel's top left: for the rows' widths from the top down, the
 *  panel's height, the radius of an outer corner, and whether the corners are squircles, as the look's are, or round. */
export function outline(widths: readonly number[], height: number, radius: number, squircles: boolean): string {
  const cs = corners(widths, height, radius),
    n = cs.length;
  let d = '';
  cs.forEach((c, i) => {
    const before = cs[(i + n - 1) % n] ?? c,
      after = cs[(i + 1) % n] ?? c,
      into = Math.hypot(c.x - before.x, c.y - before.y),
      out = Math.hypot(after.x - c.x, after.y - c.y),
      from: [number, number] = [c.x - ((c.x - before.x) / into) * c.r, c.y - ((c.y - before.y) / into) * c.r],
      to: [number, number] = [c.x + ((after.x - c.x) / out) * c.r, c.y + ((after.y - c.y) / out) * c.r],
      turnsRight = (c.x - before.x) * (after.y - c.y) - (c.y - before.y) * (after.x - c.x) > 0;
    d += `${i ? 'L' : 'M'}${num(from[0])},${num(from[1])}`;
    if (!c.r) return;
    d += squircles
      ? squircle(from, [c.x, c.y], to)
      : `A${num(c.r)},${num(c.r)} 0 0 ${turnsRight ? 1 : 0} ${num(to[0])},${num(to[1])}`;
  });
  return `${d}Z`;
}
