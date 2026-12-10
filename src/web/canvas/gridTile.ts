// How big the board's grid tile is and where it starts, in whole device pixels. A tile or an origin that falls between
// two device pixels is resampled by the browser, which smears each shape over the pixels around it. Pure, so a test can
// sweep every zoom and density without a window.
export const GRID_PITCH = 28;
// the shapes are drawn on a square this many units across, and sit in the middle of the pitch
export const SHAPE_UNITS = 26;
export const SHAPE_INSET = (GRID_PITCH - SHAPE_UNITS) / 2;
const MIN_TILE = 20;
const MAX_TILE = 40;

export type Tile = { dev: number; css: number };

// dev: the tile in device pixels, always whole. css: the same length in CSS pixels, which is what mask-size is given
export const snapTile = (css: number, dpr: number): Tile => {
  const dev = Math.max(1, Math.round(css * dpr));
  return { dev, css: dev / dpr };
};

export function gridTile(zoom: number, dpr: number): Tile {
  let s = GRID_PITCH * zoom;
  while (s < MIN_TILE) s *= 2;
  while (s > MAX_TILE) s /= 2; // dots keep their size; zooming out skips every other dot instead of crowding them
  // rounding must not carry the tile out of the 20 to 40 range, which is only whole in device pixels where it is
  const dev = Math.min(Math.floor(MAX_TILE * dpr), Math.max(Math.ceil(MIN_TILE * dpr), Math.round(s * dpr)));
  return { dev, css: dev / dpr };
}

// a position on the nearest whole device pixel
export const onDevicePixel = (css: number, dpr: number) => Math.round(css * dpr) / dpr;
