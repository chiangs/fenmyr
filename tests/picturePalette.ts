// The palette worked out of a picture's pixels, with no window. Two colours at 70% and 30% come back as their own hexes at
// 70 and 30. Shades too near to tell apart are one colour, at their mean. Pixels that are mostly transparent are not
// counted, a colour under 3% of the pixels is left out, and a smooth gradient gives no more than the most asked for. The
// same pixels give the same answer every time, whatever order the colours came in.
import assert from 'node:assert';
import { PALETTE_COLOURS, paletteOf } from '../src/shared/palette.ts';

type Rgba = [number, number, number, number];
// `n` pixels of one colour, as the bytes a canvas gives
const px = (n: number, c: Rgba) => Array.from({ length: n }, () => c).flat();
// whole pixels in a list, so a picture can be laid out the other way round
const pixels = (...colours: Rgba[]) => colours.flat();

const orange: Rgba = [0xd9, 0x77, 0x4b, 255],
  navy: Rgba = [0x2b, 0x3a, 0x55, 255];

// 70% one colour and 30% another
assert.deepStrictEqual(
  paletteOf([...px(70, orange), ...px(30, navy)]),
  [
    { hex: '#d9774b', share: 70 },
    { hex: '#2b3a55', share: 30 },
  ],
  'two colours come back as themselves with their shares, the larger first',
);
assert.deepStrictEqual(
  paletteOf([...px(30, navy), ...px(70, orange)]),
  [
    { hex: '#d9774b', share: 70 },
    { hex: '#2b3a55', share: 30 },
  ],
  'whichever came first',
);
assert.deepStrictEqual(
  paletteOf(new Uint8ClampedArray(px(4, orange))),
  [{ hex: '#d9774b', share: 100 }],
  'a canvas’s bytes',
);

// shades the eye can't tell apart are one colour, at their mean
const near: Rgba = [0xd9, 0x7a, 0x4e, 255];
assert.deepStrictEqual(
  paletteOf([...px(60, orange), ...px(40, near)]),
  [{ hex: '#d9784c', share: 100 }],
  'near-identical shades merge into one, the mean of the pixels it stands for',
);
assert.strictEqual(
  paletteOf([...px(50, orange), ...px(50, [0xe9, 0x92, 0x66, 255])]).length,
  2,
  'a shade you can see stays',
);

// pixels that are mostly transparent are not part of the picture
assert.deepStrictEqual(
  paletteOf([...px(50, orange), ...px(50, [0, 0, 255, 0])]),
  [{ hex: '#d9774b', share: 100 }],
  'a transparent pixel is not counted, so the shares are of the opaque ones',
);
assert.deepStrictEqual(paletteOf(px(20, [10, 20, 30, 0])), [], 'a picture with nothing opaque has no colours');
assert.deepStrictEqual(
  paletteOf([...px(10, [0, 0, 255, 127]), ...px(10, orange)]),
  [{ hex: '#d9774b', share: 100 }],
  '127 is out',
);
assert.deepStrictEqual(
  paletteOf([...px(10, [0, 0, 255, 128]), ...px(10, orange)]).map(s => s.share),
  [50, 50],
  'and 128 is in',
);
assert.deepStrictEqual(paletteOf([]), [], 'no pixels');
assert.deepStrictEqual(paletteOf([1, 2, 3]), [], 'less than one pixel');

// a colour under 3% is noise
const white: Rgba = [255, 255, 255, 255];
assert.deepStrictEqual(
  paletteOf([...px(98, orange), ...px(2, white)]),
  [{ hex: '#d9774b', share: 98 }],
  'two pixels in a hundred are left out, and the shares are of every counted pixel',
);
assert.deepStrictEqual(
  paletteOf([...px(97, orange), ...px(3, white)]).map(s => s.share),
  [97, 3],
  'three in a hundred stay',
);

// a smooth gradient
const ramp = Array.from({ length: 256 }, (_, i): Rgba => [i, i, i, 255]).flat();
const gradient = paletteOf(ramp);
assert(
  gradient.length > 1 && gradient.length <= PALETTE_COLOURS,
  `a gradient gives up to ${PALETTE_COLOURS}, got ${gradient.length}`,
);
assert(paletteOf(ramp, 3).length <= 3, 'and no more than the number asked for');
assert.strictEqual(paletteOf(ramp, 1).length, 1, 'one if one is asked for');
assert.deepStrictEqual(paletteOf(ramp, 0), [], 'none if none is');
const blend = Array.from(
  { length: 200 },
  (_, i): Rgba => [
    Math.round(orange[0] + ((navy[0] - orange[0]) * i) / 199),
    Math.round(orange[1] + ((navy[1] - orange[1]) * i) / 199),
    Math.round(orange[2] + ((navy[2] - orange[2]) * i) / 199),
    255,
  ],
).flat();
assert(paletteOf(blend).length <= PALETTE_COLOURS, 'so does a blend of two colours');
assert(
  gradient.every(s => /^#[0-9a-f]{6}$/.test(s.hex) && Number.isInteger(s.share) && s.share >= 3 && s.share <= 100),
  'each a lower-case #rrggbb with a whole share of at least 3',
);
assert(
  gradient.every((s, i) => i === 0 || (gradient[i - 1]?.share ?? 0) >= s.share),
  'largest first',
);

// the same pixels, the same answer, laid out either way round
const green: Rgba = [0x6b, 0x8f, 0x71, 255],
  black: Rgba = [0, 0, 0, 255];
const layout: Rgba[] = [
  ...Array.from({ length: 40 }, () => orange),
  ...Array.from({ length: 25 }, () => navy),
  ...Array.from({ length: 20 }, () => green),
  ...Array.from({ length: 10 }, () => white),
  ...Array.from({ length: 5 }, () => black),
];
const once = paletteOf(pixels(...layout));
assert.deepStrictEqual(paletteOf(pixels(...layout)), once, 'twice over');
assert.deepStrictEqual(paletteOf(pixels(...[...layout].reverse())), once, 'and the other way round');
assert.deepStrictEqual(
  once,
  [
    { hex: '#d9774b', share: 40 },
    { hex: '#2b3a55', share: 25 },
    { hex: '#6b8f71', share: 20 },
    { hex: '#ffffff', share: 10 },
    { hex: '#000000', share: 5 },
  ],
  'five distinct colours are five',
);
assert.deepStrictEqual(paletteOf(ramp), gradient, 'a gradient twice over');

console.log('picturePalette: ok');
