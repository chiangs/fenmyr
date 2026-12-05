import type { InkPoint } from '../../shared/model.ts';
import { inkPath } from './ink.ts';

// A short stroke drawn the way the selected tool really draws, for the draw bar's size row and the bubble over its knob.
// The ink is inkPath()'s own, so the pen swells where the gesture slows and the sample never drifts from a real stroke.

// A gentle S, drawn at a walking pace that is slowest at both ends: 8 points, 44 across and 13 tall, in board units and
// milliseconds, as a pointer would hand them over.
const GESTURE: InkPoint[] = [
  [0, 0, 0],
  [2.52, -2.46, 16],
  [6.57, -5.64, 32],
  [13.67, -6.5, 48],
  [21.55, -0.45, 64],
  [30.55, 6.58, 80],
  [39.68, 4.05, 96],
  [44, 0, 112],
];

// How much longer the sample's gesture is drawn for a size. Fitted into the slot, a wide stroke over a short gesture is
// all blob, so a bigger size gets a longer S (x, y and time together, so the speeds, and with them where the pen swells,
// stay the same). The length grows slower than the size: the slot shrinks the whole sample to fit, so a length that grew
// as fast as the size would leave every size the same thickness on screen. The pen's outline is a fraction of its size,
// so it keeps the gesture as drawn up to 9.
const STRETCH_FROM: Record<string, number> = { pen: 9, marker: 6, hi: 8, eraser: 8 };
export const stretch = (tool: string, size: number) => Math.max(1, (size / (STRETCH_FROM[tool] ?? 8)) ** 0.75);

// Where the sample sits: a slot of w by h px that the ink is shrunk to fit, or the board's own size times zoom, shrunk as
// a whole when it passes cap px.
export type Fit = { kind: 'slot'; w: number; h: number } | { kind: 'board'; zoom: number; cap: number };

// the size row's slot for the sample, in px: web/style.css gives .dbs-dot the same size
export const SLOT = { w: 40, h: 26 };

const PAD = 0.5;
let masks = 0;

function stretched(tool: string, size: number): InkPoint[] {
  const k = stretch(tool, size);
  return GESTURE.map(([x, y, t]): InkPoint => [+(x * k).toFixed(2), +(y * k).toFixed(2), Math.round((t ?? 0) * k)]);
}

// the pen is a filled ribbon, so its box is its outline's points; a marker's is its line's points and half its width
function inkBox(d: string, pen: boolean, pts: InkPoint[], width: number) {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number),
    xs = pen ? n.filter((_v, i) => i % 2 === 0) : pts.map(p => p[0]),
    ys = pen ? n.filter((_v, i) => i % 2 === 1) : pts.map(p => p[1]),
    pad = pen ? PAD : width / 2;
  return { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad };
}

// An eraser has no ink: a snow band with the stroke's own outline, 2 px of --ink inside its edge. The band is stroked
// twice, the outline through a mask whose luminance cuts out its middle.
function eraserLayers(line: string, width: number, ring: number, box: { x: number; y: number; w: number; h: number }) {
  const id = `eraseMask${masks++}`,
    cut = Math.max(0.1, width - 2 * ring),
    stroke = 'fill="none" stroke-linecap="round" stroke-linejoin="round"',
    reach = `x="${box.x - box.w}" y="${box.y - box.h}" width="${box.w * 3}" height="${box.h * 3}"`,
    band = `<path ${stroke} style="stroke:var(--snow)" stroke-opacity=".6" stroke-width="${width}" d="${line}"/>`,
    hole = `<path ${stroke} stroke="black" stroke-width="${cut}" d="${line}"/>`,
    mask = `<mask id="${id}" maskUnits="userSpaceOnUse" ${reach}><rect ${reach} fill="white"/>${hole}</mask>`,
    edge = `<path ${stroke} style="stroke:var(--ink)" stroke-width="${width}" mask="url(#${id})" d="${line}"/>`;
  return `<defs>${mask}</defs>${band}${edge}`;
}

// The sample's <svg> for a tool at a size in this colour. A size is in px on the board, so the box the ink fills is its true
// size at the fit's zoom; an eraser is a size on screen, so its caller gives a zoom of 1.
export function strokeSample(tool: string, size: number, colour: string, fit: Fit) {
  const eraser = tool === 'eraser',
    drawn = eraser ? 'marker' : tool,
    pts = stretched(tool, size),
    path = inkPath(pts, drawn, size, colour, true),
    d = /\sd="([^"]+)"/.exec(path)?.[1] ?? '',
    b = inkBox(d, drawn === 'pen', pts, size),
    bw = b.x1 - b.x0,
    bh = b.y1 - b.y0,
    cx = (b.x0 + b.x1) / 2,
    cy = (b.y0 + b.y1) / 2,
    slot = fit.kind === 'slot',
    // px per board unit: a slot never enlarges its ink, and a board cap shrinks the whole sample
    scale = slot ? Math.min(1, fit.w / bw, fit.h / bh) : Math.min(fit.zoom, fit.cap / bw, fit.cap / bh),
    w = slot ? fit.w : bw * scale,
    h = slot ? fit.h : bh * scale,
    view = { x: cx - w / 2 / scale, y: cy - h / 2 / scale, w: w / scale, h: h / scale },
    viewBox = `${view.x.toFixed(2)} ${view.y.toFixed(2)} ${view.w.toFixed(2)} ${view.h.toFixed(2)}`,
    ink = eraser ? eraserLayers(d, size, 2 / scale, view) : path,
    attrs = `class="stroke-sample" width="${w.toFixed(2)}" height="${h.toFixed(2)}" viewBox="${viewBox}" aria-hidden="true"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${ink}</svg>`;
}
