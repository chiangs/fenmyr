// What the glass test reads off the page (tests/glassContrast.ts): for a glass surface, the numbers its look paints it with
// and every text and icon that paints straight on it; the flat colours a board is drawn as behind it; and a painted pixel.
import type { Page } from 'playwright';
import type { Rgb } from '../../src/web/ui/color.ts';
import type { Glass } from './glassGround.ts';

type Plate = { rgb: Rgb; alpha: number };
export type Ink = {
  name: string;
  kind: 'text' | 'icon';
  rgb: Rgb;
  // the ink's own alpha times the opacity of everything between it and the glass
  alpha: number;
  // see-through backgrounds between the glass and the ink, outermost first
  plates: Plate[];
};
export type Seen = { glass: Glass; drawn: boolean; inks: Ink[]; opaque: number; unread: number };

// Runs in the page. The inks that paint on the host's glass: visible text and icons that are not on an opaque background of
// their own, with the colour each paints and what lies between it and the glass.
function read(hostSelector: string): Seen {
  const host = document.querySelector(hostSelector);
  if (!(host instanceof HTMLElement)) throw new Error(`no ${hostSelector} on the page`);
  const solid = (css: string): Rgb => {
    const [r = 0, g = 0, b = 0] = window.__paint(`rgb(from ${css} r g b / 1)`);
    return [r, g, b];
  };
  const alphaOf = (css: string) => window.__paint(css)[3] ?? 0;
  const visible = (e: Element) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const name = (e: Element) =>
    `${e.localName}${e.id ? `#${e.id}` : ''}${[...e.classList]
      .slice(0, 2)
      .map(c => `.${c}`)
      .join('')}`;

  // a token's colour as it resolves inside the host. A new element each time: one whose colour changes would start a
  // transition (delayed, under a --lag run) and still read the old colour
  const tokenColour = (token: string) => {
    const probe = document.createElement('i');
    host.append(probe);
    probe.style.backgroundColor = `rgb(from var(${token}) r g b / 1)`;
    const colour = solid(getComputedStyle(probe).backgroundColor);
    probe.remove();
    return colour;
  };
  const style = getComputedStyle(host);
  const fill = tokenColour('--vitre-fill'),
    snow = tokenColour('--snow');
  const percent = (v: string) => Number.parseFloat(style.getPropertyValue(v)) / 100;
  const glass: Glass = {
    seeBefore: getComputedStyle(host, '::before').backdropFilter,
    seeAfter: getComputedStyle(host, '::after').backdropFilter,
    fill,
    snow,
    sheen: [percent('--vitre-sheen-1'), percent('--vitre-sheen-2'), percent('--vitre-sheen-3')],
    tint: percent('--vitre-tint'),
  };

  // the board heading keeps its two layers hidden while nothing is under it, and a surface that fades has them part-way
  const layer = (pseudo: string) => {
    const l = getComputedStyle(host, pseudo);
    return l.visibility === 'visible' && Number(l.opacity) === 1;
  };
  const drawn = layer('::before') && layer('::after');

  const clipped = (e: Element) => {
    const r = e.getBoundingClientRect();
    for (let p = e.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const pr = p.getBoundingClientRect();
        if (r.right <= pr.left || r.left >= pr.right || r.bottom <= pr.top || r.top >= pr.bottom) return true;
      }
      if (p === host) break;
    }
    return r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight;
  };

  const inks: Ink[] = [];
  let opaque = 0,
    unread = 0;
  // `pseudo` is the generated text of an element, which sits on the element's own background and has its own
  const add = (el: Element, kind: Ink['kind'], paint: string, opacity: number, label: string, pseudo?: string) => {
    const chain: Element[] = [];
    for (let e: Element | null = el; e && e !== host; e = e.parentElement) chain.unshift(e);
    const plates: Plate[] = [];
    let alpha = alphaOf(paint) * opacity,
      shows = true,
      faded = false;
    const layers = chain.map(e => getComputedStyle(e));
    if (pseudo) layers.push(getComputedStyle(el, pseudo));
    for (const s of layers) {
      alpha *= Number(s.opacity) || 0;
      faded = faded || Number(s.opacity) < 1;
      if (s.backgroundImage !== 'none') {
        unread++;
        shows = false;
        break;
      }
      const a = alphaOf(s.backgroundColor);
      if (a >= 0.995) {
        opaque++;
        shows = false;
        break;
      }
      if (a > 0) plates.push({ rgb: solid(s.backgroundColor), alpha: a });
    }
    // an ancestor's opacity over a see-through pill fades the pill as well, which is not worked out here
    if (shows && faded && plates.length) {
      unread++;
      shows = false;
    }
    if (shows && alpha > 0)
      inks.push({ name: `${name(el)}${pseudo ?? ''} ${label}`.trim(), kind, rgb: solid(paint), alpha, plates });
  };

  const fields = new Set(['text', 'search', 'url', 'email', 'number', 'tel', 'password']);
  for (const el of host.querySelectorAll('*')) {
    if (!visible(el) || clipped(el) || el.closest(':disabled, [aria-disabled="true"], [inert]')) continue;
    const box = el.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    const s = getComputedStyle(el);
    if (el instanceof SVGSVGElement) {
      if (!el.hasAttribute('data-ico') || el.classList.contains('brand-mark')) continue;
      // the regular and duotone drawings share one icon; only the one that is shown paints
      for (const shape of el.querySelectorAll('path, circle, rect, line, polyline, polygon, ellipse')) {
        // checkVisibility() says yes to what is inside a hidden group of an SVG, so look at each group up to the icon; a tool's
        // hover fill is a group at opacity 0 until the pointer is on it
        let drawn = true;
        for (let g: Element | null = shape; g && g !== el; g = g.parentElement) {
          const look = getComputedStyle(g);
          if (look.display === 'none' || (g !== shape && Number(look.opacity) === 0)) drawn = false;
        }
        if (!drawn) continue;
        const p = getComputedStyle(shape);
        const o = Number(p.opacity) || 0;
        if (p.fill !== 'none') add(el, 'icon', p.fill, Number(p.fillOpacity) * o, 'fill');
        if (p.stroke !== 'none') add(el, 'icon', p.stroke, Number(p.strokeOpacity) * o, 'stroke');
      }
      continue;
    }
    const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
    if (field) {
      if (el instanceof HTMLInputElement && !fields.has(el.type)) continue;
      if (field.value) add(el, 'text', s.color, 1, `"${field.value.slice(0, 24)}"`);
      else if (field.placeholder)
        add(
          el,
          'text',
          getComputedStyle(el, '::placeholder').color,
          1,
          `placeholder "${field.placeholder.slice(0, 24)}"`,
        );
      continue;
    }
    const words = [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => (n.textContent ?? '').trim());
    const text = words.join(' ').trim();
    if (text) add(el, 'text', s.color, 1, `"${text.slice(0, 24)}"`);
    for (const pseudo of ['::before', '::after']) {
      const p = getComputedStyle(el, pseudo);
      // a tooltip's words are drawn by the control's ::after and are hidden until it is hovered
      if (/^"[^"]/.test(p.content) && p.display !== 'none' && p.visibility === 'visible' && Number(p.opacity) > 0)
        add(el, 'text', p.color, 1, p.content.slice(0, 26), pseudo);
    }
  }
  return { glass, drawn, inks, opaque, unread };
}

export const inksOn = (page: Page, host: string) => page.evaluate(read, host);

// The flat colours a board is painted as behind a surface, in the page's own words: the bare board, four card fills, and a
// board in the look's own ink, which is as dark behind a light look and as light behind a dark one as a board gets. Without
// it every backdrop is light in a light look, and nothing a theme's tint, dim or highlight does could fail it.
const BACKDROPS = [
  ['the bare board', '--board'],
  ['a Snow card', '--card-white'],
  ['a Cloudberry card', '--card-butter'],
  ['a Lingonberry card', '--card-pink'],
  ['a Fjord card', '--card-sky'],
  ['a board in its own ink', '--ink'],
] as const;

export const backdrops = (page: Page) =>
  page.evaluate(
    // a new element for each, so none starts a transition from the one before
    names =>
      names.map(([label, token]): [string, Rgb] => {
        const probe = document.createElement('i');
        document.body.append(probe);
        probe.style.backgroundColor = `rgb(from var(${token}) r g b / 1)`;
        const [r = 0, g = 0, b = 0] = window.__paint(getComputedStyle(probe).backgroundColor);
        probe.remove();
        return [label, [r, g, b]];
      }),
    BACKDROPS.map(([label, token]) => [label, token] as const),
  );

// the pixel the compositor painted at a point of the page
export const pixelAt = async (page: Page, x: number, y: number): Promise<Rgb> => {
  const png = (await page.screenshot({ clip: { x, y, width: 1, height: 1 } })).toString('base64');
  return page.evaluate(async png => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no canvas to read the screenshot with');
    ctx.drawImage(img, 0, 0);
    const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b] satisfies Rgb;
  }, png);
};
