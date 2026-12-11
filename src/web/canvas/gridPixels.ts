// The drawings for screens under 2 device pixels per CSS pixel, where a shape drawn on the 26-unit square (gridLook.ts)
// lands between pixels and blurs. Each is drawn straight in device pixels for one tile size: bars are whole pixels
// thick, and the round shapes are scanned one pixel at a time, a pixel being drawn when its centre is inside, so no
// edge ever falls between two pixels. Sizes follow the 26-unit design (`k` device pixels per CSS pixel of the grid's
// spacing, `size`) and the tile's size, so the shapes still grow as the board zooms in, and sit in the middle of the tile.
import { shapeInset } from './gridTile.ts';

type Inside = (x: number, y: number) => boolean;

const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`;
const middle = (dev: number, size: number) => Math.floor((dev - size) / 2);

function scan(dev: number, size: number, inside: Inside) {
  const k = dev / size,
    inset = shapeInset(size);
  let path = '';
  for (let y = 0; y < dev; y++) {
    let from = -1;
    for (let x = 0; x <= dev; x++) {
      const on = x < dev && inside((x + 0.5) / k - inset, (y + 0.5) / k - inset);
      if (on && from < 0) from = x;
      else if (!on && from >= 0) {
        path += rect(from, y, x - from, 1);
        from = -1;
      }
    }
  }
  return path;
}

const disc =
  (cx: number, cy: number, r: number): Inside =>
  (x, y) =>
    (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

const stroke =
  (ax: number, ay: number, bx: number, by: number, width: number): Inside =>
  (x, y) => {
    const dx = bx - ax,
      dy = by - ay,
      t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= (width / 2) ** 2;
  };

// two arcs meeting at points `length` apart and `width` across the middle, turned `turn` radians about its centre
const lens = (cx: number, cy: number, length: number, width: number, turn: number): Inside => {
  const h = width / 2,
    r = (h * h + (length / 2) ** 2) / (2 * h),
    d = r - h,
    cos = Math.cos(turn),
    sin = Math.sin(turn);
  return (x, y) => {
    const a = (x - cx) * cos + (y - cy) * sin,
      b = (y - cy) * cos - (x - cx) * sin;
    return a * a + (b - d) ** 2 <= r * r && a * a + (b + d) ** 2 <= r * r;
  };
};

const any =
  (...parts: Inside[]): Inside =>
  (x, y) =>
    parts.some(p => p(x, y));

const BAR = 1.5;

// the bars cross on one centre only when both lengths are odd or both even
function cross(dev: number, size: number) {
  const k = dev / size,
    bar = Math.max(1, Math.round(BAR * k));
  let arm = Math.round(6.8 * k);
  if ((arm - bar) % 2 !== 0) arm += 1;
  const a = middle(dev, arm),
    b = middle(dev, bar);
  return rect(a, b, arm, bar) + rect(b, a, bar, arm);
}

function square(dev: number, size: number) {
  const side = Math.max(1, Math.round(4.2 * (dev / size))),
    a = middle(dev, side);
  return rect(a, a, side, side);
}

export type Pixelled = 'cross' | 'square' | 'cloudberry' | 'berry' | 'leaf';

const DRAW: Record<Pixelled, (dev: number, size: number) => string> = {
  cross,
  square,
  berry: (dev, size) => scan(dev, size, disc(13, 13, 3.8)),
  // the five lobes and the two sepals can't be told apart at this size: a plain body with a V of two sepals above it
  cloudberry: (dev, size) =>
    scan(dev, size, any(disc(13, 14.3, 3.9), stroke(13, 10.7, 10.6, 8.8, 1), stroke(13, 10.7, 15.4, 8.8, 1))),
  leaf: (dev, size) => scan(dev, size, lens(13.6, 12.8, 9.7, 4.2, (20 * Math.PI) / 180)),
};

export const isPixelled = (shape: string): shape is Pixelled => Object.hasOwn(DRAW, shape);

export const pixelDrawing = (shape: Pixelled, dev: number, size: number) => {
  const d = DRAW[shape](dev, size);
  return `<path d="${d}"/>`;
};
