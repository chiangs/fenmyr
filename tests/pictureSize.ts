// A picture's size is read from the first bytes of its data: URL, so the host can charge a build's pictures by what each
// costs the model and the window can say the same before the build is sent. No app runs here. PNG, JPEG (with segments
// before its frame, some of them as long as one can be), GIF and the three kinds of WebP give their size, from headers
// built by hand and from real ones an encoder wrote. Anything else, from junk to a cut-off file, gives none, and is charged
// at the most a picture can cost.
import assert from 'node:assert';
import { PICTURE_TOKENS, pictureTokens } from '../src/shared/contextFit.ts';
import { pictureCost, pictureSize } from '../src/shared/pictureSize.ts';

const u16 = (n: number) => [n >> 8, n & 0xff];
const le16 = (n: number) => [n & 0xff, n >> 8];
const le24 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
const le32 = (n: number) => [...le24(n), Math.floor(n / 2 ** 24)];
const be32 = (n: number) => [Math.floor(n / 2 ** 24), ...le24(n).reverse()];
const text = (s: string) => [...s].map(c => c.charCodeAt(0));
const data = (bytes: readonly number[] | Buffer, mime = 'image/png') =>
  `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;

const png = (w: number, h: number) => [
  0x89,
  ...text('PNG'),
  0x0d,
  0x0a,
  0x1a,
  0x0a,
  ...be32(13),
  ...text('IHDR'),
  ...be32(w),
  ...be32(h),
  8,
  6,
  0,
  0,
  0,
  ...be32(0),
];
const gif = (w: number, h: number) => [...text('GIF89a'), ...le16(w), ...le16(h), 0xf7, 0, 0, 0, 0, 0, 0x3b];
// a segment is its marker, its length (which counts itself) and its bytes
const segment = (marker: number, body: readonly number[]) => [0xff, marker, ...u16(body.length + 2), ...body];
const frame = (marker: number, w: number, h: number) =>
  segment(marker, [8, ...u16(h), ...u16(w), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const jpeg = (w: number, h: number, before: readonly number[] = [], sof = 0xc0) => [
  0xff,
  0xd8,
  ...before,
  ...frame(sof, w, h),
  ...segment(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]),
  0xff,
  0xd9,
];
const riff = (chunk: readonly number[]) => [...text('RIFF'), ...le32(chunk.length + 4), ...text('WEBP'), ...chunk];
const chunk = (kind: string, body: readonly number[]) => [...text(kind), ...le32(body.length), ...body];
// the lossy frame's tag, start code and size, whose top two bits are a scaling that isn't part of the size
const vp8 = (w: number, h: number) =>
  riff(chunk('VP8 ', [0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, ...le16(w | 0x4000), ...le16(h | 0x8000), 0, 0, 0, 0]));
// the lossless header holds both sizes less one in 14 bits each
const vp8l = (w: number, h: number) =>
  riff(chunk('VP8L', [0x2f, ...le32((w - 1) | ((h - 1) * 2 ** 14) | (1 << 28)), 0, 0, 0, 0]));
// the extended header holds the canvas, each side less one in 24 bits
const vp8x = (w: number, h: number) => riff(chunk('VP8X', [0x10, 0, 0, 0, ...le24(w - 1), ...le24(h - 1)]));

const sizes: [string, string, [number, number]][] = [
  ['a PNG', data(png(210, 80)), [210, 80]],
  ['a PNG wider than 65,535 px', data(png(70_000, 3)), [70_000, 3]],
  ['a GIF', data(gif(17, 9), 'image/gif'), [17, 9]],
  ['a lossy WebP', data(vp8(321, 123), 'image/webp'), [321, 123]],
  ['a lossless WebP', data(vp8l(3_000, 1_001), 'image/webp'), [3_000, 1_001]],
  ['an extended WebP', data(vp8x(16_000, 9_000), 'image/webp'), [16_000, 9_000]],
  ['a JPEG', data(jpeg(640, 480), 'image/jpeg'), [640, 480]],
  ['a progressive JPEG', data(jpeg(65, 33, [], 0xc2), 'image/jpeg'), [65, 33]],
  // real files, written by an encoder
  [
    'a real lossy WebP',
    'data:image/webp;base64,UklGRkgAAABXRUJQVlA4IDwAAAAwAwCdASolABcAPtFmrFCoJaQipWgBABoJZwDOsA8KmggAAP7qZf9VU9frW//jeP8l39u+yk8rGE8AAAA=',
    [37, 23],
  ],
  ['a real lossless WebP', 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvKIAEAAdQjyLXo/+BiOh/AAA=', [41, 19]],
  [
    'a real extended WebP, whose canvas comes before its picture',
    'data:image/webp;base64,UklGRkAAAABXRUJQVlA4WAoAAAAIAAAAHQAAEwAAVlA4TBEAAAAvHcAEAAdQjyLXo/+BiOh/AABFWElGCAAAAGFiY2RlZmdo',
    [30, 20],
  ],
];
for (const [what, url, want] of sizes) assert.deepStrictEqual(pictureSize(url), want, `${what} gives its size`);

// A JPEG's frame comes after whatever its maker put first: the marker segments are walked, and a byte that looks like a frame
// marker inside one is not one.
const app = (marker: number, bytes: number) => segment(marker, new Array<number>(bytes).fill(0));
const decoy = segment(0xe1, [...text('Exif'), 0, 0, 0xff, 0xc0, 0x00, 0x11, 8, 0x03, 0xe8, 0x03, 0xe8]);
const table = segment(0xc4, [0, ...new Array<number>(16).fill(0)]);
const arithmetic = segment(0xcc, [0, 0]);
for (const [what, before] of [
  ['a JFIF header', segment(0xe0, [...text('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])],
  [
    'segments as long as one can be, over the 64 KB a first read would take',
    [...app(0xe1, 65_533), ...app(0xe2, 65_533)],
  ],
  ['a byte pair that looks like a frame inside another segment', decoy],
  ['the tables, which are C4 and CC and not frames', [...table, ...arithmetic, ...app(0xdb, 66)]],
  ['fill bytes before a marker, and a restart marker with no length', [0xff, 0xff, 0xff, 0xd0, ...app(0xe1, 11)]],
] as const)
  for (const odd of [0, 1, 2])
    assert.deepStrictEqual(
      pictureSize(data(jpeg(1_440, 900, [...new Array<number>(odd).fill(0xff), ...before]), 'image/jpeg')),
      [1_440, 900],
      `a JPEG with ${what}, ${odd} fill bytes in front, gives its size`,
    );

// what has no size to give
const whole = png(400, 300);
const none: [string, string][] = [
  ['an empty string', ''],
  ['a URL that isn’t data', 'https://example.com/a.png'],
  ['a data URL that isn’t base64', 'data:image/svg+xml;charset=utf-8,%3Csvg%20width%3D%22400%22%3E'],
  ['no data at all', 'data:image/png;base64,'],
  ['three zero bytes, which is what “AAAA” is', 'data:image/png;base64,AAAA'],
  ['text that isn’t base64', 'data:image/png;base64,!!!!'],
  [
    'an SVG, however it is encoded',
    data(text('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"/>'), 'image/svg+xml'),
  ],
  ['a PNG cut off before its size', data(whole.slice(0, 18))],
  ['a PNG with no width', data(png(0, 10))],
  ['a PNG that names another chunk first', data([...whole.slice(0, 12), ...text('IDAT'), ...whole.slice(16)])],
  ['a GIF with no height', data(gif(10, 0), 'image/gif')],
  ['a GIF cut off in its size', data(gif(10, 10).slice(0, 8), 'image/gif')],
  ['a RIFF file that isn’t WebP', data([...text('RIFF'), 0, 0, 0, 0, ...text('WAVE'), ...text('fmt '), 0, 0, 0, 0])],
  ['a WebP with a chunk it doesn’t know first', data(riff(chunk('ALPH', [0, 0, 0, 0, 0, 0, 0, 0])), 'image/webp')],
  ['a JPEG that ends before a frame', data([0xff, 0xd8, ...segment(0xe0, [0, 0, 0]), 0xff, 0xd9], 'image/jpeg')],
  ['a JPEG whose scan comes before a frame', data([0xff, 0xd8, ...segment(0xda, [0, 0, 0]), 0xff, 0xd9], 'image/jpeg')],
  ['a JPEG cut off inside a segment', data(jpeg(10, 10, app(0xe1, 500)).slice(0, 300), 'image/jpeg')],
  ['a JPEG cut off inside its frame', data(jpeg(10, 10).slice(0, 9), 'image/jpeg')],
  [
    'a JPEG whose segment has a length too short to be one',
    data([0xff, 0xd8, 0xff, 0xe0, 0, 1, 0xff, 0xc0], 'image/jpeg'),
  ],
  ['a JPEG with nothing after its start', data([0xff, 0xd8], 'image/jpeg')],
  ['bytes that are no picture', data(text('GOOD DAY TO YOU, THIS IS NOT A PICTURE AT ALL'))],
];
for (const [what, url] of none) assert.strictEqual(pictureSize(url), null, `${what} gives no size`);

// a picture is charged by its size, and one whose size isn't known at the most a picture can cost
assert.strictEqual(pictureCost(data(png(210, 80))), 24, 'a sketched button costs 24');
assert.strictEqual(pictureCost(data(png(210, 80))), pictureTokens(210, 80), 'which is what chat charges for the size');
assert.strictEqual(pictureCost(data(jpeg(1_000, 1_000), 'image/jpeg')), 1_296, 'a JPEG by its own size');
assert.strictEqual(pictureCost(data(png(3_840, 2_160))), PICTURE_TOKENS, 'the biggest picture costs the most');
assert(
  pictureCost(data(png(9_000, 9_000))) <= PICTURE_TOKENS,
  'a bigger one is shrunk to the limits, and costs no more',
);
assert.strictEqual(
  pictureCost('data:image/png;base64,AAAA'),
  PICTURE_TOKENS,
  'a picture that can’t be read is charged at its worst',
);
assert.strictEqual(pictureCost('stamps/myra.png'), PICTURE_TOKENS, 'so is a path, which has no bytes to read');

console.log('PICTURE SIZE OK');
