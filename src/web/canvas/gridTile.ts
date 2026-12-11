// How big the board's grid tile is and where it starts, in whole device pixels. A tile or an origin that falls between
// two device pixels is resampled by the browser, which smears each shape over the pixels around it. Pure, so a test can
// sweep every zoom, density and grid size without a window.

// The spacings Settings offers, in CSS pixels at 100% zoom. A saved size is read back as the nearest of them, so the list
// can change without breaking what people saved.
export const GRID_SIZES = [
  { px: 20, name: 'Tight' },
  { px: 24, name: 'Close' },
  { px: 28, name: 'Default' },
  { px: 34, name: 'Roomy' },
  { px: 40, name: 'Wide' },
] as const;
export const DEFAULT_GRID = 28;

export function nearestGridSize(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_GRID;
  let best: number = DEFAULT_GRID;
  for (const { px } of GRID_SIZES) if (Math.abs(px - v) < Math.abs(best - v)) best = px;
  return best;
}

// the shapes are drawn on a square this many units across, and sit in the middle of the grid's spacing; below 26 the
// inset is negative, which is fine, as every shape fills only the middle of its square
export const SHAPE_UNITS = 26;
export const shapeInset = (size: number) => (size - SHAPE_UNITS) / 2;

export type Tile = { dev: number; css: number };

// dev: the tile in device pixels, always whole. css: the same length in CSS pixels, which is what mask-size is given
export const snapTile = (css: number, dpr: number): Tile => {
  const dev = Math.max(1, Math.round(css * dpr));
  return { dev, css: dev / dpr };
};

// The tile stays between 5/7 and 10/7 of the grid's size (20 to 40 px at 28), a factor of 2, so halving or doubling it
// always lands inside.
export function gridTile(zoom: number, dpr: number, size: number): Tile {
  const min = (size * 5) / 7,
    max = (size * 10) / 7;
  let s = size * zoom;
  while (s < min) s *= 2;
  while (s > max) s /= 2; // dots keep their size; zooming out skips every other dot instead of crowding them
  // rounding must not carry the tile out of its range, which is only whole in device pixels where it is
  const dev = Math.min(Math.floor(max * dpr), Math.max(Math.ceil(min * dpr), Math.round(s * dpr)));
  return { dev, css: dev / dpr };
}

// a position on the nearest whole device pixel
export const onDevicePixel = (css: number, dpr: number) => Math.round(css * dpr) / dpr;
