// What each grid shape looks like, decided here and nowhere else: the board's grid, the picker in Settings and the cursor
// preview behind "Your cursor" all read it, so they cannot disagree about which shape is drawn or whether any is.
import { isPixelled, type Pixelled, pixelDrawing } from './gridPixels.ts';
import { DEFAULT_GRID, shapeInset, snapTile } from './gridTile.ts';

export const GRID_SHAPES = ['none', 'dot', 'cross', 'square', 'cloudberry', 'berry', 'leaf'] as const;
export type GridShape = (typeof GRID_SHAPES)[number];
export const isGridShape = (v: unknown): v is GridShape => GRID_SHAPES.some(s => s === v);

// each shape's name, and its SVG drawn on a 26 × 26 square, which sits in the middle of the grid's spacing
const DRAWN: Record<GridShape, [name: string, svg: string]> = {
  none: [
    'None',
    '<circle cx="13" cy="13" r="3.7" fill="none" stroke="#000" stroke-width="1.4"/><path d="M10.4 10.4L15.6 15.6" stroke="#000" stroke-width="1.4" stroke-linecap="round"/>',
  ],
  dot: ['Dots', '<circle cx="13" cy="13" r="1.6"/>'],
  cross: [
    'Crosses',
    '<rect x="9.6" y="12.25" width="6.8" height="1.5" rx=".75"/><rect x="12.25" y="9.6" width="1.5" height="6.8" rx=".75"/>',
  ],
  square: ['Squares', '<rect x="10.9" y="10.9" width="4.2" height="4.2" rx=".9"/>'],
  cloudberry: [
    'Cloudberries',
    '<path d="M11.48 11.45A1.61 1.61 0 0 1 14.52 11.45A1.61 1.61 0 0 1 16.41 13.82A1.61 1.61 0 0 1 15.73 16.78A1.61 1.61 0 0 1 13 18.1A1.61 1.61 0 0 1 10.27 16.78A1.61 1.61 0 0 1 9.59 13.82A1.61 1.61 0 0 1 11.48 11.45Z"/><path d="M13 10.63C11.88 10.7 10.77 10.14 10.52 8.9C11.88 8.84 12.94 9.39 13 10.63ZM13 10.63C14.12 10.7 15.23 10.14 15.48 8.9C14.12 8.84 13.06 9.39 13 10.63Z"/>',
  ],
  berry: [
    'Berries',
    '<path d="M11.53 9.95A1.56 1.56 0 0 1 14.47 9.95A1.56 1.56 0 0 1 16.3 12.25A1.56 1.56 0 0 1 15.65 15.11A1.56 1.56 0 0 1 13 16.38A1.56 1.56 0 0 1 10.35 15.11A1.56 1.56 0 0 1 9.7 12.25A1.56 1.56 0 0 1 11.53 9.95Z"/>',
  ],
  leaf: [
    'Leaves',
    '<path d="M9.2 15.2C12.8 15.4 16.4 13.6 17.2 9.6C12.8 9.4 9.4 11.2 9.2 15.2Z" transform="rotate(55 13 13)"/>',
  ],
};

export const gridName = (shape: GridShape) => DRAWN[shape][0];

const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

// from this many device pixels per CSS pixel, the drawings above are sharp as they are
const SHARP = 2;

const svg = (size: number, body: string, more: string[] = []) => {
  const attrs = [
    'xmlns="http://www.w3.org/2000/svg"',
    `width="${size}"`,
    `height="${size}"`,
    `viewBox="0 0 ${size} ${size}"`,
    'fill="#000"',
    ...more,
  ].join(' ');
  return url(`<svg ${attrs}>${body}</svg>`);
};

const tile = (shape: GridShape, size: number) => {
  const [, drawing] = DRAWN[shape],
    at = shapeInset(size),
    inset = `translate(${at} ${at})`;
  return svg(size, `<g transform="${inset}">${drawing}</g>`);
};

// the same shape drawn in whole device pixels for a tile `dev` pixels across (gridPixels.ts)
const pixelTile = (shape: Pixelled, dev: number, size: number) => {
  const drawing = pixelDrawing(shape, dev, size);
  return svg(dev, drawing, ['shape-rendering="crispEdges"']);
};

// the board asks at every zoom step and every pan, so a mask is made once and the same string comes back
const made = new Map<string, string>();
const once = (key: string, make: () => string) => {
  let mask = made.get(key);
  if (mask === undefined) {
    mask = make();
    made.set(key, mask);
  }
  return mask;
};

const maskOf = (shape: GridShape, tileCss: number, dpr: number, size: number) => {
  if (dpr >= SHARP || !isPixelled(shape)) return once(`${shape} @${size}`, () => tile(shape, size));
  const { dev } = snapTile(tileCss, dpr);
  return once(`${shape} ${dev} @${size}`, () => pixelTile(shape, dev, size));
};

// visible: whether the grid is drawn at all. mask: the CSS mask that draws the shape in a tile `tileCss` across on a screen of
// `dpr` device pixels per CSS pixel, for a grid whose spacing at 100% is `size`; null for the plain dots that a gradient
// draws. Shapes drawn for a screen under 2 depend on the tile, so a caller that zooms asks again at each tile size.
export const gridLook = (
  shape: GridShape,
  tileCss: number,
  dpr: number,
  size: number,
): { visible: boolean; mask: string | null } => ({
  visible: shape !== 'none',
  mask: shape === 'none' || shape === 'dot' ? null : maskOf(shape, tileCss, dpr, size),
});

// How far a pressed shape's edge reaches, in the units its tile is drawn in
const EDGE = 1;
// a pressed dot's edges, sized as the plain dots are, which stay one size at every zoom
const dotEdges = (light: number) =>
  [
    'radial-gradient(circle at calc(50% - .5px) calc(50% - .5px), rgb(0 0 0 / .42) .8px, transparent 1.9px)',
    `radial-gradient(circle at calc(50% + 1px) calc(50% + 1px), rgb(255 255 255 / ${light}) 1.1px, transparent 2.2px)`,
  ].join(', ');
// how strong the lit lip is: white shows far more on a dark board
const LIP = { light: 0.42, dark: 0.13 };

// the wall is the shape less itself moved down and right, in the shade, and the lip is what the moved one shows past it, in the light
const edges = (size: number, shape: string, light: number, more: string[]) => {
  const all = `<rect width="${size}" height="${size}" fill="#fff"/>`,
    moved = `<g transform="translate(${EDGE} ${EDGE})">${shape}</g>`,
    cut = (id: string, by: string) => `<mask id="${id}" maskUnits="userSpaceOnUse">${all}${by}</mask>`,
    masks = `${cut('w', moved)}${cut('l', shape)}`;
  const wall = `<g mask="url(#w)"><g fill-opacity=".42">${shape}</g></g>`,
    lip = `<g mask="url(#l)"><g fill="#fff" fill-opacity="${light}">${moved}</g></g>`;
  return svg(size, `${masks}${wall}${lip}`, more);
};

/** The edges that press the grid's shapes into the board in the matte finish, as a background for a tile `tileCss` across, in
 *  black and white over the board's colour and the grid's own dots; null for a grid that draws nothing. */
export const gridEdges = (
  shape: GridShape,
  tileCss: number,
  dpr: number,
  size: number,
  mode: keyof typeof LIP,
): string | null => {
  const lip = LIP[mode];
  if (shape === 'none') return null;
  if (shape === 'dot') return dotEdges(lip);
  if (dpr >= SHARP || !isPixelled(shape))
    return once(`edges ${mode} ${shape} @${size}`, () => {
      const at = shapeInset(size),
        [, drawing] = DRAWN[shape];
      return edges(size, `<g transform="translate(${at} ${at})">${drawing}</g>`, lip, []);
    });
  const { dev } = snapTile(tileCss, dpr);
  return once(`edges ${mode} ${shape} ${dev} @${size}`, () =>
    edges(dev, pixelDrawing(shape, dev, size), lip, ['shape-rendering="crispEdges"']),
  );
};

// the picker draws every choice at this size, so plain dots and None get a glyph of their own where the board has no mask
// (the 26-unit design at 60 px, grown to the default 28 spacing and made even so it centres on a whole pixel in its 32 px
// button); the picker shows the shapes, so it draws them the same whatever the grid's size
export const GLYPH_TILE = 64;
export const gridGlyph = (shape: GridShape, dpr: number) =>
  gridLook(shape, GLYPH_TILE, dpr, DEFAULT_GRID).mask ?? tile(shape, DEFAULT_GRID);
