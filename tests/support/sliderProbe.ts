// What a slider test measures that a value can't say: where the wrapper and its two drawn halves lie, and the colour
// the screen paints at a point. Both are read from the running page, because the halves are pseudo-elements laid out by
// the stylesheet and a handle or a dot exists only as pixels.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { type Rect, still } from './settled.ts';

type Part = { display: string; left: number; top: number; width: number; height: number };
export const geometry = async (page: Page, sel: string) => {
  await still(page);
  const g = await page.evaluate(sel => {
    const wrap = document.querySelector(sel);
    const input = wrap?.querySelector('input');
    if (!(wrap instanceof HTMLElement) || !(input instanceof HTMLInputElement)) return null;
    const part = (pseudo: string): Part => {
      const s = getComputedStyle(wrap, pseudo);
      return {
        display: s.display,
        left: parseFloat(s.left),
        top: parseFloat(s.top),
        width: parseFloat(s.width),
        height: parseFloat(s.height),
      };
    };
    const { x, y, width, height } = wrap.getBoundingClientRect();
    const lo = Number(input.min);
    return {
      box: { x, y, width, height },
      // the native handle sits by the input's own value, which --p follows except while the slider reads Mixed
      along: (Number(input.value) - lo) / (Number(input.max) - lo),
      p: Number(wrap.style.getPropertyValue('--p')),
      state: wrap.dataset.state ?? '',
      // the handle's box is twice its drawn width, and a pseudo-element of the input can't be measured
      thumb: 2 * parseFloat(getComputedStyle(wrap).getPropertyValue('--_hw')),
      before: part('::before'),
      after: part('::after'),
    };
  }, sel);
  if (!g) throw new Error(`no slider at ${sel}`);
  return g;
};
export const centreOf = (g: Awaited<ReturnType<typeof geometry>>) =>
  g.box.x + g.thumb / 2 + g.along * (g.box.width - g.thumb);

// pixels as the screen paints them
type Colour = readonly [number, number, number];
type Pixels = { x: number; y: number; w: number; data: number[] };
export async function look(page: Page, box: Rect): Promise<Pixels> {
  const x = Math.floor(box.x),
    y = Math.floor(box.y),
    w = Math.ceil(box.x + box.width) - x,
    h = Math.ceil(box.y + box.height) - y;
  const png = await page.screenshot({ clip: { x, y, width: w, height: h } });
  const shot = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    ctx?.drawImage(bitmap, 0, 0);
    return { w: bitmap.width, data: Array.from(ctx?.getImageData(0, 0, bitmap.width, bitmap.height).data ?? []) };
  }, Array.from(png));
  assert.strictEqual(shot.w, w, 'a screenshot pixel is a CSS pixel');
  return { x, y, w, data: shot.data };
}
export const pixelAt = (p: Pixels, x: number, y: number): Colour => {
  const i = ((Math.floor(y) - p.y) * p.w + (Math.floor(x) - p.x)) * 4;
  return [p.data[i] ?? 0, p.data[i + 1] ?? 0, p.data[i + 2] ?? 0];
};
export const apart = (a: Colour, b: Colour) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
export const activeOf = async (page: Page, sel: string): Promise<Colour> => {
  const [r, g, b] = await page.evaluate(
    sel => window.__paint(getComputedStyle(document.querySelector(sel) ?? document.body).getPropertyValue('--_active')),
    sel,
  );
  return [r, g, b];
};

// The handle is 28 px tall and the track 10, so a point 6 px down is on the handle and off the track: the end dot, which
// a Mixed slider still draws at its end where the handle would be, can't be taken for it. Beside it, 12 px over, is the
// dropdown's own ground.
export async function handleProbe(page: Page, sel: string) {
  const g = await geometry(page, sel);
  const px = await look(page, { x: g.box.x - 2, y: g.box.y, width: g.box.width + 4, height: g.box.height });
  const cx = centreOf(g),
    y = g.box.y + 6;
  return { on: pixelAt(px, cx, y), ground: pixelAt(px, cx - 12, y), active: await activeOf(page, sel) };
}

// A raised handle is the panel's colour on the panel, so the colour at its middle can't tell it from the ground; its shadow can.
// The dark one falls to the bottom right, so a point just under the slider, a little right of the handle's middle, is darker
// with a handle there than a point as far down and at the other end of the slider, which has only the ground.
export async function shadowUnder(page: Page, sel: string) {
  const g = await geometry(page, sel);
  const px = await look(page, { x: g.box.x - 2, y: g.box.y, width: g.box.width + 4, height: g.box.height + 12 });
  const y = g.box.y + g.box.height + 4,
    cx = centreOf(g),
    far = g.along < 0.5 ? g.box.x + g.box.width - 4 : g.box.x + 4;
  return apart(pixelAt(px, cx + 6, y), pixelAt(px, far, y));
}
