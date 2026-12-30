// Draws web/grain.png, the grain of the matte finish (src/web/settings/matteFinish.ts): a rough face lit from the top left, as black
// and white at a low alpha, so one picture lies over every theme's colours. It is drawn ahead and not by an SVG filter, which the
// browser would run again each time the board pans. The noise comes from a seed and wraps, so the tile has no seam.
//
//   node tools/grain.ts
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const FILE = path.resolve(import.meta.dirname, '..', 'web', 'grain.png');
// twice the 256 px style.css draws it at, so it is as fine as a pixel on a dense screen
const SIZE = 512;
// how steep the bumps are, and how much of black and of white the steepest slopes take, out of 255
const SLOPE = 2.2;
const DARK = 28;
const LIGHT = 34;

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const at = (field: Float64Array, x: number, y: number) => field[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)] ?? 0;

const each = (fn: (x: number, y: number) => number) =>
  Float64Array.from({ length: SIZE * SIZE }, (_, i) => fn(i % SIZE, Math.floor(i / SIZE)));

// each point with its neighbours, weighed 1 2 1 across and then down
const soften = (field: Float64Array) => {
  const across = each((x, y) => (at(field, x - 1, y) + 2 * at(field, x, y) + at(field, x + 1, y)) / 4);
  return each((x, y) => (at(across, x, y - 1) + 2 * at(across, x, y) + at(across, x, y + 1)) / 4);
};

function heights() {
  const next = random(7),
    fine = soften(each(() => next())),
    broad = soften(soften(soften(each(() => next()))));
  return each((x, y) => at(fine, x, y) + 0.3 * at(broad, x, y));
}

// grey and alpha: a slope that faces the top left is lit, one that faces away is shaded
function pixels() {
  const h = heights(),
    rows = Buffer.alloc(SIZE * (1 + SIZE * 2));
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const slope = at(h, x + 1, y) - at(h, x - 1, y) + at(h, x, y + 1) - at(h, x, y - 1),
        lit = Math.max(-1, Math.min(1, slope * SLOPE)),
        to = y * (1 + SIZE * 2) + 1 + x * 2;
      rows[to] = lit > 0 ? 255 : 0;
      // in steps of 2, which packs the file to a third and can't be told from every step
      rows[to + 1] = Math.round((Math.abs(lit) * (lit > 0 ? LIGHT : DARK)) / 2) * 2;
    }
  return rows;
}

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]),
    size = Buffer.alloc(4),
    sum = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  sum.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([size, body, sum]);
}

const head = Buffer.alloc(13);
head.writeUInt32BE(SIZE, 0);
head.writeUInt32BE(SIZE, 4);
// 8 bits a channel, grey with alpha
head.writeUInt8(8, 8);
head.writeUInt8(4, 9);
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', head),
  chunk('IDAT', zlib.deflateSync(pixels(), { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync(FILE, png);
console.log(`wrote web/grain.png (${Math.round(png.length / 1024)} KB)`);
