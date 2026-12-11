import type { Card, Wire } from '../../shared/model.ts';
import { arrowOf } from '../../shared/wireArrow.ts';
import { wireHandles, wires } from '../core/dom.ts';
import { byId, session } from '../core/state.ts';
import { closestTo } from '../ui/dom.ts';
import { angledRoute, awayFrom, pinPoint } from './wireRoute.ts';
import { drawWireWords, isTyping, warmWords } from './wireWords.ts';

type Point = { x: number; y: number };
type Pin = { u: number; v: number };

// a card as the wires measure it: a big title counts as 50 tall
const boxOf = (c: Card) => ({ x: c.x, y: c.y, w: c.w, h: c.type === 'bigTitle' ? 50 : c.h });
const center = (c: Card) => ({ x: c.x + c.w / 2, y: c.y + (c.type === 'bigTitle' ? 25 : c.h / 2) });

function edgePoint(c: Card, toward: Point) {
  // where the line from a card's center toward a point leaves the card
  const m = center(c),
    dx = toward.x - m.x,
    dy = toward.y - m.y,
    hw = c.w / 2 + 6,
    hh = (c.type === 'bigTitle' ? 25 : c.h / 2) + 6;
  const k = Math.min(Math.abs(dx) ? hw / Math.abs(dx) : Infinity, Math.abs(dy) ? hh / Math.abs(dy) : Infinity, 1);
  return { x: m.x + dx * k, y: m.y + dy * k };
}

export function pinAt(c: Card, w: Point): Pin {
  // the nearest point on the card's edge to where you dropped the end
  const h = c.type === 'bigTitle' ? 50 : c.h,
    u = Math.max(0, Math.min(1, (w.x - c.x) / c.w)),
    v = Math.max(0, Math.min(1, (w.y - c.y) / h));
  const d = [u, 1 - u, v, 1 - v],
    k = d.indexOf(Math.min(...d)),
    r = (x: number) => Math.round(x * 1000) / 1000;
  return k === 0 ? { u: 0, v: r(v) } : k === 1 ? { u: 1, v: r(v) } : k === 2 ? { u: r(u), v: 0 } : { u: r(u), v: 1 };
}

// The ends of a wire, its handle and normal, and the points its arrowheads come from, c0 for the one at p0 and c1 for the
// one at p2: a curve's control point for both, and for an angled wire the nearest point of its route that isn't the end.
// An angled wire's route is pts, which a curve has none of.
// axis is what a Z's ends run along, which an L and a curve have none of.
export function wireGeom(l: Wire, a: Card, b: Card) {
  if (l.angled) {
    const { pts, axis, p0, p2, handle, n } = angledRoute(boxOf(a), boxOf(b), l.pa, l.pb, l.turn ?? 0.5);
    return { p0, p2, c0: awayFrom(p0, pts), c1: awayFrom(p2, pts.toReversed()), handle, mid: handle, n, pts, axis };
  }
  const ca = l.pa ? pinPoint(boxOf(a), l.pa) : center(a),
    cb = l.pb ? pinPoint(boxOf(b), l.pb) : center(b),
    p0 = l.pa ? ca : edgePoint(a, cb),
    p2 = l.pb ? cb : edgePoint(b, ca);
  const dx = p2.x - p0.x,
    dy = p2.y - p0.y,
    len = Math.hypot(dx, dy) || 1,
    n = { x: -dy / len, y: dx / len },
    mid = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
  const bend = l.bend ?? Math.min(80, len * 0.2); // a gentle curve unless you've set your own
  const c1 = { x: mid.x + n.x * bend, y: mid.y + n.y * bend },
    handle = { x: mid.x + (n.x * bend) / 2, y: mid.y + (n.y * bend) / 2 };
  return { p0, p2, c0: c1, c1, handle, mid, n, pts: null, axis: null };
}

// the geometry of a wire between its cards, or null when one of them is gone
export function geomOf(l: Wire) {
  const a = byId(l.a),
    b = byId(l.b);
  return a && b ? wireGeom(l, a, b) : null;
}

// a wire's two ends: the card each is on and where
type End = { id: string; p: Point };
const endsOf = (l: Wire, g: { p0: Point; p2: Point }): End[] => [
  { id: l.a, p: g.p0 },
  { id: l.b, p: g.p2 },
];
const sameEnd = (x: End, y: End) => x.id === y.id && Math.hypot(x.p.x - y.p.x, x.p.y - y.p.y) <= 1;

/** The other angled wires that share l's bar: a Z on the same axis with an end on the same card at the same point as one
 *  of l's, within 1 px. A parent's children are such wires, and they keep one bar when its turn moves. */
export function turnMates(l: Wire): Wire[] {
  const g = geomOf(l);
  if (!g?.axis) return [];
  const mine = endsOf(l, g);
  return session.board.wires.filter(s => {
    const h = s.id !== l.id && s.angled ? geomOf(s) : null;
    return h?.axis === g.axis && endsOf(s, h).some(e => mine.some(m => sameEnd(e, m)));
  });
}

// connector weight and colour; a colour from a board file is checked before it goes into the page
export const wireW = (l: Wire) => (l.w === 4 || l.w === 6 ? l.w : 2);
export const wireColor = (l: Wire) => (/^#[0-9a-f]{3,8}$/i.test(l.color || '') ? l.color : '');

// the drawing sits in an SVG shifted by this much, so lines off the top or left of the board still show
const O = 5000;
const shift = (p: Point) => ({ x: p.x + O, y: p.y + O });

// an arrowhead with its tip at p2, where the line arrives from c1, sized to the line's weight
function arrowPath(c1: Point, p2: Point, ww: number) {
  const ux = p2.x - c1.x,
    uy = p2.y - c1.y,
    ul = Math.hypot(ux, uy) || 1,
    ax = ux / ul,
    ay = uy / ul,
    tip = shift(p2),
    hl = 11 + (ww - 2) * 2,
    hw = 7 + (ww - 2) * 1.2,
    lx = tip.x - ax * hl - ay * hw,
    ly = tip.y - ay * hl + ax * hw,
    rx = tip.x - ax * hl + ay * hw,
    ry = tip.y - ay * hl - ax * hw;
  return `M${lx} ${ly} L${tip.x} ${tip.y} L${rx} ${ry}`;
}

// a straight-sided line through points, in the drawing's own coordinates
const through = (pts: Point[]) =>
  pts
    .map((p, i) => {
      const s = shift(p);
      return `${i ? 'L' : 'M'}${s.x} ${s.y}`;
    })
    .join(' ');

// one connector: its line, arrow and invisible wide hit area, and selected, a glow behind it; its handles are drawn apart,
// above its words
function wireMarkup(l: Wire, a: Card, b: Card, on: boolean) {
  const g = wireGeom(l, a, b),
    p0 = shift(g.p0),
    c1 = shift(g.c1),
    p2 = shift(g.p2),
    hd = shift(g.handle),
    d = g.pts ? through(g.pts) : `M${p0.x} ${p0.y} Q${c1.x} ${c1.y} ${p2.x} ${p2.y}`,
    // weight (regular 2, medium 4, bold 6) and colour; unset means the defaults, which follow the theme
    ww = wireW(l),
    k = ww / 2,
    color = wireColor(l),
    colorCss = color ? `stroke:${color};` : '',
    widthCss = ww !== 2 ? `stroke-width:${ww};` : '',
    sty = colorCss + widthCss,
    dashLen = 6 * k,
    gapLen = 7 * k,
    ds = l.dash && ww !== 2 ? `stroke-dasharray:${dashLen} ${gapLen};` : '',
    dash = l.dash ? ' dash' : '',
    haloW = ww + 6,
    hitW = Math.max(16, ww + 12),
    // one path holds both heads, so the halo of a selected wire covers them together
    pointing = arrowOf(l),
    start: [Point, Point] = [g.p0, g.c0],
    end: [Point, Point] = [g.p2, g.c1],
    heads = pointing === 'both' ? [start, end] : pointing === 'end' ? [end] : [],
    ad = heads.map(([tip, from]) => arrowPath(from, tip, ww)).join(' '),
    arrow = ad ? `<path class="w-arrow" style="${sty}" d="${ad}"/>` : '',
    // selected: a soft blue glow behind the line, so its real colour stays visible
    lineHalo = on ? `<path class="w-halo" style="stroke-width:${haloW}" d="${d}"/>` : '',
    arrowHalo = on && ad ? `<path class="w-halo" style="stroke-width:${haloW}" d="${ad}"/>` : '',
    // a curve has a dot that bends it and a Z one that moves its turn, which an L has none of
    bendDot = l.angled && !g.axis ? '' : `<circle class="w-bend" data-wire="${l.id}" cx="${hd.x}" cy="${hd.y}" r="7"/>`,
    ends = on
      ? `<circle class="w-end" data-end="a" data-wire="${l.id}" cx="${p0.x}" cy="${p0.y}" r="6"/><circle class="w-end" data-end="b" data-wire="${l.id}" cx="${p2.x}" cy="${p2.y}" r="6"/>${bendDot}`
      : '';
  return {
    line: `${lineHalo}${arrowHalo}<path class="w${dash}" style="${sty}${ds}" d="${d}"/>${arrow}<path class="w-hit" style="stroke-width:${hitW}" data-wire="${l.id}" d="${d}"/>`,
    ends,
  };
}

// the line that follows the pointer while you draw a new connector
function liveMarkup(a: Point, b: Point) {
  const s = shift(a),
    e = shift(b),
    mx = (a.x + b.x) / 2 + O,
    my = (a.y + b.y) / 2 - 30 + O;
  return `<path class="live" d="M${s.x} ${s.y} Q${mx} ${my} ${e.x} ${e.y}"/>`;
}

export function renderWires(live?: { a: Point; b: Point }) {
  let h = '',
    ends = '';
  for (const l of session.board.wires) {
    const a = byId(l.a),
      b = byId(l.b);
    if (!a || !b) continue;
    const m = wireMarkup(l, a, b, session.selWire === l.id);
    h += m.line;
    if (!isTyping(l.id)) ends += m.ends;
  }
  if (live) h += liveMarkup(live.a, live.b);
  wires.innerHTML = h;
  wireHandles.innerHTML = ends;
  drawWireWords();
}

export function initWires() {
  // ---------- connectors: curved lines from edge to edge; select one to bend it, re-attach it, or restyle it ----------
  session.selWire = null;
  const warm = (on: boolean) => (e: PointerEvent) => warmWords(closestTo(e.target, '.w-hit')?.dataset.wire, on);
  wires.addEventListener('pointerover', warm(true));
  wires.addEventListener('pointerout', warm(false));
}
