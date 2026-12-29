import type { CardOf } from '../../shared/model.ts';
import { skStyle } from '../canvas/render.ts';
import { roundedD } from '../tools/pen.ts';

type Shape = CardOf<'shape'>;
export let CIC: Record<string, string> = {};

export const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch (_e) {
    return u;
  }
};

export const SHAPE_FILL: Record<string, string> = {
  gray: '#e4dfd8',
  pink: '#f2a59a',
  butter: '#f6c47a',
  mint: '#b5d69e',
  sky: '#a9c9e6',
  lilac: '#cdb8e6',
  peach: '#dccdb8',
  ink: '#3b342d',
};

// a line can be wavy, zigzag or loopy: waves = how tight, round = sharp → soft (or the loop size), wobble = hand-drawn looseness. Drawn in the 0–100 box
function squigPath(c: Shape) {
  const n = Math.max(0.5, c.waves ?? 6),
    r = (c.round ?? 60) / 100,
    wob = (c.wobble ?? 0) / 100,
    A = 46,
    st = c.squig;
  let seed = [...String(c.id || 'x')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const p1 = rnd() * 6.28,
    p2 = rnd() * 6.28,
    p3 = rnd() * 6.28;
  const wobAmp = (u: number) =>
      1 + wob * 0.55 * (Math.sin(6.28 * 0.37 * u + p1) * 0.6 + Math.sin(6.28 * 0.83 * u + p2) * 0.4),
    drift = (u: number) => wob * A * 0.22 * Math.sin(6.28 * 0.21 * u + p3);
  const pts: string[] = [],
    N = Math.ceil(4 * n) * 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      u = n * t;
    let x: number, y: number;
    if (st === 'loopy') {
      const k = 1 + r * 1.8,
        th = 6.28318 * u;
      x = ((th - k * Math.sin(th)) / (6.28318 * n)) * 100;
      y = 50 - A * 0.8 * Math.cos(th) * wobAmp(u) + drift(u);
    } else {
      const sn = Math.sin(6.28318 * u),
        tri = (2 / Math.PI) * Math.asin(sn),
        mix = r;
      x = t * 100;
      y = 50 - A * (tri * (1 - mix) + sn * mix) * wobAmp(u) + drift(u);
    }
    pts.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `M${pts.join(' L')}`;
}

const STAR: [number, number][] = [
  [50, 3],
  [62, 36],
  [97, 37],
  [69, 58],
  [79, 93],
  [50, 72],
  [21, 93],
  [31, 58],
  [3, 37],
  [38, 36],
];
const TRIANGLE = [
  { x: 50, y: 2 },
  { x: 98, y: 98 },
  { x: 2, y: 98 },
];

// a corner radius in the shape's own 100-unit box
const roundIn = (c: Shape) => ((c.radius ?? 0) * 100) / Math.max(1, Math.min(c.w || 160, c.h || 160));

// the one piece of the shape that's drawn: its outline with fill and stroke attributes already written out
function shapeBody(c: Shape, attrs: string, f: string) {
  switch (c.shape || 'rect') {
    case 'rect': {
      const rx = c.radius != null ? Math.min(50, (c.radius * 100) / Math.max(1, c.w || 160)) : 10,
        ry = c.radius != null ? Math.min(50, (c.radius * 100) / Math.max(1, c.h || 160)) : 10;
      return `<rect x="0" y="0" width="100" height="100" rx="${rx}" ry="${ry}" ${attrs}/>`;
    }
    case 'circle':
      return `<ellipse cx="50" cy="50" rx="50" ry="50" ${attrs}/>`;
    case 'tri': {
      const d = c.radius ? roundedD(TRIANGLE, true, roundIn(c)) : 'M50 2 L98 98 L2 98 Z';
      return `<path d="${d}" stroke-linejoin="round" ${attrs}/>`;
    }
    case 'star': {
      const d = c.radius
        ? roundedD(
            STAR.map(([x, y]) => ({ x, y })),
            true,
            roundIn(c),
          )
        : 'M50 3 L62 36 L97 37 L69 58 L79 93 L50 72 L21 93 L31 58 L3 37 L38 36 Z';
      return `<path d="${d}" ${attrs}/>`;
    }
    case 'heart':
      return `<path d="M50 92 C20 72 3 55 3 33 C3 15 17 4 31 4 C40 4 47 9 50 16 C53 9 60 4 69 4 C83 4 97 15 97 33 C97 55 80 72 50 92 Z" ${attrs}/>`;
    case 'line': {
      const ink = (c.fill || 'gray') === 'gray' ? 'var(--pen-ink)' : f,
        width = c.lw || 4;
      if ((c.squig || 'straight') === 'straight')
        return `<line x1="0" y1="50" x2="100" y2="50" style="stroke:${ink}" stroke-width="${width}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
      const d = squigPath(c),
        join = (c.round ?? 60) < 15 && c.squig === 'zigzag' ? 'miter' : 'round';
      return `<path d="${d}" fill="none" style="stroke:${ink}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="${join}" vector-effect="non-scaling-stroke"/>`;
    }
  }
  return '';
}

export function shapeSVG(c: Shape) {
  const fill = c.fill || 'gray',
    f = c.fill === 'none' ? 'none' : SHAPE_FILL[fill] ? `var(--sh-${fill})` : (c.fill ?? ''),
    sw = c.sw ?? 0,
    sk = c.stroke && sw > 0 && c.shape !== 'line',
    style = skStyle(c),
    dashes =
      style === 'dash'
        ? { 'stroke-dasharray': `${c.dl ?? 8} ${c.dg ?? 6}` }
        : style === 'dot'
          ? { 'stroke-dasharray': `0 ${(c.dg ?? 6) + sw}`, 'stroke-linecap': 'round' }
          : {};
  const P: Record<string, unknown> = sk
    ? {
        stroke: c.stroke,
        'stroke-width': c.sw,
        'vector-effect': 'non-scaling-stroke',
        'stroke-linejoin': 'round',
        ...dashes,
        style: `fill:${f}`,
      }
    : { stroke: 'none', style: `fill:${f}` };
  const attrs = Object.entries(P)
      .map(([k, v]) => `${k}="${v}"`)
      .join(' '),
    body = shapeBody(c, attrs, f),
    line = (c.shape || 'rect') === 'line' ? ' is-line' : '';
  return `<svg class="sh${line}" viewBox="0 0 100 100" preserveAspectRatio="none">${body}</svg>`;
}
export function initCardIcons() {
  // ---------- round 2 pieces: icons, shapes, link hosts ----------
  CIC = {
    doc: Icon('doc', { cls: 'cic' }),
    docEmpty: Icon('file', { cls: 'cic' }),
    canvas: Icon('grid', { cls: 'cic' }),
    link: Icon('link', { cls: 'cic' }),
  };
}
