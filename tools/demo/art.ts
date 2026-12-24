// Draws the demo's pictures: each SVG in a folder, at the size it states, as a small WebP of the same name in another. The
// app's own page does it, so no browser is installed for it, and a picture comes out the same on every machine that has
// this build of Electron. A page is given, since the caller starts the app and a test has one already.
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';

const SIZE = /<svg\b[^>]*?\swidth="(\d+(?:\.\d+)?)(?:px)?"[^>]*?\sheight="(\d+(?:\.\d+)?)(?:px)?"/s;

/** The size an SVG states, in pixels, from the width and height of its root. */
export function sizeOfSvg(svg: string): { w: number; h: number } {
  const stated = SIZE.exec(svg);
  const w = Number(stated?.[1]),
    h = Number(stated?.[2]);
  if (!(w > 0 && h > 0)) throw new Error('the svg states no width and height on its root');
  return { w, h };
}

// WebP, as the page makes it: the svg drawn on a canvas of its size. Transparent where the svg is.
const draw = (page: Page, svg: string, { w, h }: { w: number; h: number }) =>
  page.evaluate(
    ([source, width, height]) =>
      new Promise<string>((res, rej) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);
          res(canvas.toDataURL('image/webp', 0.9));
        };
        img.onerror = () => rej(new Error('the svg could not be drawn'));
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
      }),
    [svg, w, h] as const,
  );

/** Writes `<name>.webp` in `to` for each `<name>.svg` in `from`, and returns the names written. */
export async function drawArt(page: Page, from: string, to: string): Promise<string[]> {
  const drawn: string[] = [];
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from).filter(x => x.endsWith('.svg'))) {
    const svg = fs.readFileSync(path.join(from, f), 'utf8'),
      url = await draw(page, svg, sizeOfSvg(svg)),
      name = `${path.basename(f, '.svg')}.webp`;
    if (!url.startsWith('data:image/webp;base64,')) throw new Error(`${f} did not come out as a WebP`);
    fs.writeFileSync(path.join(to, name), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    drawn.push(name);
  }
  return drawn;
}
