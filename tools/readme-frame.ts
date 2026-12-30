// What tools/readme-shots.ts and tools/readme-scenes.ts share: opening the app at the size the README's screenshots are
// taken at, grabbing the window or a part of it, and scaling a grab (or joining several) into a PNG in assets/readme/.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { type Board, type Launched, launch, settle } from '../tests/support/launch.ts';

export const OUT = path.resolve(import.meta.dirname, '..', 'assets', 'readme');
/** Every picture is this wide: GitHub's README column at twice its pixels. */
export const WIDTH = 1760;
export const MODES = ['light', 'dark'] as const;
// twice the pixels of a 1440 × 900 window; the screen is set so the window is not cut down to the headless default
const SCREEN = ['--force-device-scale-factor=2', '--ozone-override-screen-size=2880,1800'];

// the app opens on a board, so it needs one before the example is made; it shows in the sidebar beside it
export const FIRST: Board = {
  id: 'trip',
  name: 'Trip notes',
  cards: [{ id: 'n1', type: 'note', x: 0, y: 0, w: 200, h: 120, text: 'Bog boots' }],
  links: [],
  tray: [],
};

/** A part of the window, in the page's pixels. */
export type Clip = { x: number; y: number; width: number; height: number };
type Open = { board?: Board; env?: Record<string, string>; size?: [number, number] };

/** Draws every tile again. The tiles first drawn at start-up keep the anti-aliasing of their rounded corners and shadows
 *  from whichever raster they got, and about one run in four draws a panel's edge differently with the same layout; a full
 *  repaint makes every run draw it alike, as tools/visual-diff.ts finds too. Whatever is focused loses its focus, since the
 *  page is hidden for a frame, so a step that focuses something comes after it. */
export async function repaintAll(page: Page) {
  await page.evaluate(async () => {
    const frames = () => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    document.body.style.visibility = 'hidden';
    void document.body.offsetHeight;
    await frames();
    document.body.style.visibility = '';
    await frames();
  });
}

// The shortcut legend sits over the sidebar's lower panels in a window this short, so the pictures leave it out.
export async function opened(settings: Record<string, unknown>, { board = FIRST, env, size = [1440, 900] }: Open = {}) {
  const l = await launch({
    boards: [board],
    open: board.id,
    settings: { keys: false, ...settings },
    flags: SCREEN,
    env,
  });
  await l.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0]?.setSize(w ?? 0, h ?? 0), size);
  await settle(l.page);
  await repaintAll(l.page);
  return l;
}

/** The example board, "My first board", opened in a window made by `opened`. Its colour, its ids and the tilt of the
 *  cards waiting in Unsorted are drawn at random, so they are drawn from a seed. */
export async function withExample(settings: Record<string, unknown>, open: Open = {}): Promise<Launched> {
  const l = await opened(settings, open);
  // A small seeded generator stands in for Math.random during the synchronous start of the call only, since the sprites'
  // own frames draw lots between awaits.
  await l.page.evaluate(() => {
    const real = Math.random;
    let s = 0x9e3779b9;
    Math.random = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    try {
      return window.__fenmyr.createExample();
    } finally {
      Math.random = real;
    }
  });
  // sleeps on purpose: the new board fits itself to the window after it opens, and nothing says when that is done
  await settle(l.page, 1500);
  await repaintAll(l.page);
  return l;
}

// Myra's sprites are drawn by the clock and glance about by chance, and no two runs shoot her at the same moment. Each
// frame loop is run on a clock of our own until it reaches a time at which she is not blinking, with her glance pinned
// straight ahead, and then left alone, so what she last drew is what the shot takes. The app is settled by then, so
// nothing else is waiting on a frame.
async function pinMyra(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>(done => {
        const ask = window.requestAnimationFrame.bind(window);
        const at = 3_300_020;
        const step = 40;
        const frames = 120;
        const counted = new Map<FrameRequestCallback, number>();
        Math.random = () => 0.4;
        window.requestAnimationFrame = cb => {
          const n = counted.get(cb) ?? 0;
          counted.set(cb, n + 1);
          if (n < frames) setTimeout(() => cb(at - step * (frames - 1 - n)), 0);
          return 0;
        };
        // sleeps on purpose: the loops end by themselves, and nothing says when the last has
        setTimeout(() => {
          window.requestAnimationFrame = ask;
          done();
        }, 1500);
      }),
  );
}

/** The window, or `clip` of it, as a PNG data URL at the page's pixels. Myra's button, whose glow breathes, is held at
 *  rest, and Myra herself is pinned. */
export async function grab(page: Page, clip?: Clip) {
  await page.addStyleTag({ content: '.m-pill { animation: none !important; }' });
  await pinMyra(page);
  const shot = await page.screenshot(clip ? { clip } : {});
  return `data:image/png;base64,${shot.toString('base64')}`;
}

type Place = { url: string; x: number; y: number; width: number; round?: number };

// Draws each grab at its place on a canvas and returns it as a PNG data URL. A grab is halved until it is within twice
// its place's width first, since the browser's one-step scale of a much larger picture is jagged. The canvas is as tall
// as `height`, or as the first grab at its width.
async function draw(page: Page, width: number, height: number | null, places: Place[]) {
  return page.evaluate(
    async ({ width, height, places }) => {
      const load = async (url: string) => {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
      };
      const make = (w: number, h: number) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d');
        if (!g) throw new Error('no 2D canvas');
        g.imageSmoothingQuality = 'high';
        return { c, g };
      };
      const images = await Promise.all(places.map(p => load(p.url)));
      const first = images[0];
      if (!first) throw new Error('nothing to draw');
      const tall = (img: HTMLImageElement, w: number) => Math.round((img.height * w) / img.width);
      const out = make(width, height ?? tall(first, width));
      for (const [i, p] of places.entries()) {
        const img = images[i];
        if (!img) continue;
        let src: CanvasImageSource = img;
        let sw = img.width;
        let sh = img.height;
        while (sw >= p.width * 2) {
          const half = make(Math.ceil(sw / 2), Math.ceil(sh / 2));
          half.g.drawImage(src, 0, 0, half.c.width, half.c.height);
          src = half.c;
          sw = half.c.width;
          sh = half.c.height;
        }
        const h = tall(img, p.width);
        out.g.save();
        if (p.round) {
          out.g.beginPath();
          out.g.roundRect(p.x, p.y, p.width, h, p.round);
          out.g.clip();
        }
        out.g.drawImage(src, p.x, p.y, p.width, h);
        out.g.restore();
      }
      return out.c.toDataURL('image/png');
    },
    { width, height, places },
  );
}

function write(name: string, url: string) {
  const file = path.join(OUT, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(url.split(',')[1] ?? '', 'base64'));
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
}

/** Saves the window, or `clip` of it, as assets/readme/<name>.png, WIDTH wide. */
export async function save(page: Page, name: string, clip?: Clip) {
  write(name, await draw(page, WIDTH, null, [{ url: await grab(page, clip), x: 0, y: 0, width: WIDTH }]));
  // the matte finish's grain makes a full-colour PNG of the window about 3 MB, and in 256 colours it looks the same at a fifth of
  // that. A joined picture keeps its colours, since every theme's are in it
  const file = path.join(OUT, `${name}.png`);
  execFileSync('magick', [file, '+dither', '-colors', '256', '-strip', '-define', 'png:compression-level=9', file]);
}

/** Saves grabs of one size joined into `cols` columns, left to right and top to bottom, with a gap and rounded corners. */
export async function saveJoined(page: Page, name: string, urls: string[], cols: number) {
  const gap = 22;
  const cell = Math.floor((WIDTH - gap * (cols - 1)) / cols);
  const sizes = await page.evaluate(async url => {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { w: img.width, h: img.height };
  }, urls[0] ?? '');
  const tall = Math.round((sizes.h * cell) / sizes.w);
  const rows = Math.ceil(urls.length / cols);
  const places = urls.map((url, i) => ({
    url,
    x: (i % cols) * (cell + gap),
    y: Math.floor(i / cols) * (tall + gap),
    width: cell,
    round: 18,
  }));
  write(name, await draw(page, cols * cell + gap * (cols - 1), rows * tall + gap * (rows - 1), places));
}
