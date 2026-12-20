// What tests/softScroll.ts reads off the raised look's scrollbar: every element on the page that scrolls and the parts its bar is
// drawn from, the thumb's three colours as the tokens paint them, and a pixel of the page as it is painted.
import type { Page } from 'playwright';
import { contrast, hexOf } from '../../src/web/ui/color.ts';

export type Scroller = {
  name: string;
  scrollbarWidth: string;
  gutter: string;
  bar: number;
  button: string;
  trackFill: number;
  thumb: { fill: number[]; border: number; radius: number; clip: string };
  ends: { top: number; bottom: number };
  need: { top: number; bottom: number };
};

// Every element that is showing and scrolls up and down (overflow auto or scroll, and not one that hides its bar on purpose), with the
// parts of its scrollbar as the page computes them: the bar's width, its arrows, its track and its thumb, how far in the track's ends
// are, and how far in they have to be for the thumb to clear the round corner of the element or of a panel round it. A corner of
// radius r takes a thumb whose edge is dx in from the side out of the top or the bottom by r - sqrt(r^2 - (r - dx)^2).
export async function scrollers(page: Page): Promise<Scroller[]> {
  return page.evaluate(() => {
    const out: Scroller[] = [];
    const clear = (r: number, dx: number) => (dx >= r || r <= 0 ? 0 : r - Math.sqrt(r * r - (r - dx) * (r - dx)));
    for (const el of document.querySelectorAll('body *')) {
      if (!(el instanceof HTMLElement) || !el.checkVisibility()) continue;
      const s = getComputedStyle(el);
      if (!['auto', 'scroll'].includes(s.overflowY) || s.scrollbarWidth === 'none') continue;
      const part = (pseudo: string) => getComputedStyle(el, pseudo);
      const thumb = part('::-webkit-scrollbar-thumb'),
        track = part('::-webkit-scrollbar-track');
      const w = Number.parseFloat(part('::-webkit-scrollbar').width);
      const pill = (w - Number.parseFloat(thumb.borderLeftWidth) * 2) / 2;
      const r = el.getBoundingClientRect();
      const ltr = s.direction === 'ltr';
      const ends = { top: Number.parseFloat(track.marginTop), bottom: Number.parseFloat(track.marginBottom) };
      // the thumb's outer edge, in from the edge of the element on the side the bar is
      const edge = ltr
        ? r.right - Number.parseFloat(s.borderRightWidth) - (w - pill) / 2
        : r.left + Number.parseFloat(s.borderLeftWidth) + (w - pill) / 2;
      const need = { top: 0, bottom: 0 };
      for (let a: HTMLElement | null = el; a; a = a.parentElement) {
        const as = getComputedStyle(a),
          ar = a.getBoundingClientRect();
        // only a box the element is inside has a corner for it to clear (a closed overlay is scaled and moved off its own box)
        if (r.left < ar.left - 1 || r.right > ar.right + 1 || r.top < ar.top - 1 || r.bottom > ar.bottom + 1) continue;
        const dx = ltr ? ar.right - edge : edge - ar.left,
          px = (v: string) =>
            v.endsWith('%') ? (Number.parseFloat(v) / 100) * Math.min(ar.width, ar.height) : Number.parseFloat(v),
          top = px(ltr ? as.borderTopRightRadius : as.borderTopLeftRadius),
          bottom = px(ltr ? as.borderBottomRightRadius : as.borderBottomLeftRadius);
        // the room the corner takes from the top or the bottom of the track, less what lies between the track's end and the box's
        need.top = Math.max(need.top, clear(top, dx) - (r.top + Number.parseFloat(s.borderTopWidth) - ar.top));
        need.bottom = Math.max(
          need.bottom,
          clear(bottom, dx) - (ar.bottom - (r.bottom - Number.parseFloat(s.borderBottomWidth))),
        );
      }
      const name = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}`;
      out.push({
        name,
        scrollbarWidth: s.scrollbarWidth,
        gutter: s.scrollbarGutter,
        bar: w,
        button: part('::-webkit-scrollbar-button').display,
        trackFill: window.__paint(track.backgroundColor)[3],
        thumb: {
          fill: window.__paint(thumb.backgroundColor),
          border: Number.parseFloat(thumb.borderLeftWidth),
          radius: Number.parseFloat(thumb.borderTopLeftRadius),
          clip: thumb.backgroundClip,
        },
        ends,
        need,
      });
    }
    return out;
  });
}

// The thumb's three colours as the tokens paint them, and the panel's fill, as [red, green, blue, alpha]
export async function scrollColours(page: Page) {
  return page.evaluate(() => {
    const el = document.createElement('div');
    // the lag run delays every change, so the probe takes none, or it would read each token before it lands
    el.style.setProperty('transition', 'none', 'important');
    document.body.append(el);
    const paint = (name: string) => {
      el.style.background = `var(${name})`;
      return window.__paint(getComputedStyle(el).backgroundColor);
    };
    const out = {
      rest: paint('--scroll-thumb'),
      hover: paint('--scroll-thumb-hover'),
      drag: paint('--scroll-thumb-drag'),
      fill: paint('--raised-fill'),
    };
    el.remove();
    return out;
  });
}

// One pixel of the page as it is painted, as red, green and blue: a screenshot of that pixel, read back through a canvas
export async function pixelAt(page: Page, x: number, y: number) {
  const png = await page.screenshot({ clip: { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 } });
  return page.evaluate(
    async url => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const g = canvas.getContext('2d');
      if (!g) throw new Error('no canvas');
      g.drawImage(img, 0, 0);
      return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
    },
    `data:image/png;base64,${png.toString('base64')}`,
  );
}

// A colour with some alpha laid over an opaque one, and the contrast between two opaque colours
export const over = (top: readonly number[], under: readonly number[]) =>
  [0, 1, 2].map(i => Math.round((top[i] ?? 0) * (top[3] ?? 1) + (under[i] ?? 0) * (1 - (top[3] ?? 1))));
export const ratio = (a: readonly number[], b: readonly number[]) =>
  contrast(hexOf([a[0] ?? 0, a[1] ?? 0, a[2] ?? 0]), hexOf([b[0] ?? 0, b[1] ?? 0, b[2] ?? 0]));
