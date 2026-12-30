// Draws web/grain.png and web/grain-dark.png, the grain of the matte finish (src/web/settings/matteFinish.ts): fine noise lit from the
// top left, as black and white at a low alpha, so it lies over any theme's colours. An SVG filter draws it here, once, as in the app
// the browser would run the filter again each time the board pans. The noise wraps, so the tile has no seam.
//
//   node tools/grain.ts
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launch } from '../tests/support/launch.ts';

const WEB = path.resolve(import.meta.dirname, '..', 'web');
// twice the 256 px style.css draws it at, so it is as fine as a pixel on a dense screen
const SIZE = 512;
// How much of black and of white a point takes for how far its grey is from the middle. White shows far more than black on a dark
// board, so the dark looks have a picture of their own with less of it
const FILES = [
  { file: 'grain.png', shade: 0.25, light: 0.38 },
  { file: 'grain-dark.png', shade: 0.52, light: 0.1 },
];
// the light's height in degrees and how strong the relief is; the last step puts a flat face at the middle grey
const ELEVATION = 58;
const GAIN = 0.55;
const flat = Math.sin((ELEVATION * Math.PI) / 180) - 0.035,
  middle = 0.5 - flat * GAIN,
  channels = ['R', 'G', 'B'].map(c => `<feFunc${c} type="linear" slope="${GAIN}" intercept="${middle}"/>`).join('');
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 256 256">
  <filter id="g" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="1.5" numOctaves="2" seed="7" stitchTiles="stitch"/>
    <feDiffuseLighting surfaceScale="1.1" lighting-color="#fff">
      <feDistantLight azimuth="225" elevation="${ELEVATION}"/>
    </feDiffuseLighting>
    <feComponentTransfer>${channels}</feComponentTransfer>
  </filter>
  <rect width="256" height="256" filter="url(#g)"/>
</svg>`;

// the drawing's greys, one for each point
async function draw() {
  const l = await launch();
  try {
    return await l.page.evaluate(
      async ([svg, size]) => {
        const picture = new Image();
        picture.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        await picture.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no canvas to draw on');
        ctx.drawImage(picture, 0, 0);
        const { data } = ctx.getImageData(0, 0, size, size);
        return Array.from({ length: size * size }, (_, i) => data[i * 4] ?? 0);
      },
      [SVG, SIZE] as const,
    );
  } finally {
    await l.close();
  }
}

// each row a byte of 0, then grey and alpha for each point
function rows(greys: number[], shade: number, light: number) {
  const out = Buffer.alloc(SIZE * (1 + SIZE * 2)),
    mean = greys.reduce((sum, g) => sum + g, 0) / greys.length;
  for (const [i, grey] of greys.entries()) {
    const off = (grey - mean) / 127.5,
      to = Math.floor(i / SIZE) * (1 + SIZE * 2) + 1 + (i % SIZE) * 2;
    out[to] = off > 0 ? 255 : 0;
    out[to + 1] = Math.min(255, Math.round(Math.abs(off) * (off > 0 ? light : shade) * 255));
  }
  return out;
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

const greys = await draw();
for (const { file, shade, light } of FILES) {
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(rows(greys, shade, light), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path.join(WEB, file), png);
  console.log(`wrote web/${file} (${Math.round(png.length / 1024)} KB)`);
}
