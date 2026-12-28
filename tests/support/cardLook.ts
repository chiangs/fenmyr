// What tests/cardStyle.ts reads: a board with a note, a list, a doc, a section and a kanban, and what a card's paper draws as it
// paints (its fill and shadows, the splash's box, its words), with the checks on it that Flat, Raised and Splash share.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { BOARD_FORMAT } from '../../src/shared/boardFormat.ts';
import { launch } from './launch.ts';
import { installPaint } from './paint.ts';
import { still } from './settled.ts';

const card = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  ...more,
});
export const cardBoard = {
  id: 'b',
  name: 'Cards',
  v: BOARD_FORMAT,
  cards: [
    card('n1', 'note', 0, 0, 260, 190, {
      color: 'butter',
      title: 'A title',
      body: 'Some words',
      label: 'Pinned',
      tags: ['idea'],
      due: '2099-01-01',
    }),
    card('n2', 'note', 300, 0, 220, 120, { color: 'white', body: 'A white note' }),
    card('d1', 'doc', 300, 150, 240, 52, { title: 'A doc', body: 'Some words in it' }),
    card('l1', 'checklist', 560, 0, 240, 180, {
      color: 'mint',
      title: 'A list',
      items: [
        { t: 'one', done: false },
        { t: 'two', done: true },
      ],
    }),
    card('s1', 'section', 0, 260, 400, 260, { name: 'A section', color: 'sky' }),
    card('kb', 'collection', 460, 260, 640, 300, {
      name: 'This week',
      color: 'white',
      kanban: true,
      kids: ['k1', 'k2', 'k3'],
      colOf: { k1: 0, k2: 1, k3: 2 },
      cols: 3,
      colNames: ['To do', 'Doing', 'Done'],
      colLimit: [0, 3, 0],
    }),
    card('k1', 'note', 0, 0, 220, 100, { color: 'pink', body: 'In a column' }),
    card('k2', 'note', 0, 0, 220, 100, { color: 'sky', body: 'In the next one' }),
    card('k3', 'note', 0, 0, 220, 100, { color: 'mint', body: 'And the last' }),
    card('im', 'image', 900, 0, 200, 150, { src: 'stamps/myra-happy.png' }),
  ],
  links: [],
  tray: [],
  view: { x: 120, y: 120, z: 1 },
};

export const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [cardBoard], open: 'b', settings });
  await installPaint(l.page);
  await l.page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  await still(l.page);
  return l;
};

export type Rgba = [number, number, number, number];
type Box = { left: number; top: number; w: number; h: number; cardW: number; cardH: number };
export type Look = {
  classes: string[];
  fill: Rgba;
  // a card's colour, as the page names it, for the fill to be told from the panel's
  cardColour: Rgba;
  panel: Rgba;
  shadows: { offsets: [number, number, number]; colour: Rgba }[];
  // the card's colour in a corner of its paper: the hill's box in the paper's own pixels, the colour it starts from and the one it
  // ends on in the corner, the corner's radius, and the box of the two lines beside it, as "left top width height"
  splash: { box: Box; own: Rgba; fill: Rgba; end: Rgba; radius: string; lines: string; cut: boolean } | null;
  ink: Rgba;
  panelInk: Rgba;
};

// What a card's paper draws. `id` is a card, and `colour` the name of its colour variable.
export const look = (page: Page, id: string, colour: string): Promise<Look> =>
  page.evaluate(
    ([id, colour]) => {
      const el = document.querySelector(`#cards [data-id="${id}"]`);
      const paper = el?.querySelector(':scope > .card-paper');
      if (!(el instanceof HTMLElement) || !paper) throw new Error(`no card ${id}`);
      const css = getComputedStyle(paper),
        body = getComputedStyle(document.body),
        // the shadows are separated by commas that are not inside a colour's brackets
        parts: string[] = [];
      let depth = 0,
        from = 0;
      const text = css.boxShadow;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === '(') depth++;
        else if (text[i] === ')') depth--;
        else if (text[i] === ',' && depth === 0) {
          parts.push(text.slice(from, i).trim());
          from = i + 1;
        }
      }
      parts.push(text.slice(from).trim());
      const shadows = parts.flatMap(p => {
        const m = /^(.*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/.exec(p);
        if (!m) return [];
        const offsets: [number, number, number] = [Number(m[2]), Number(m[3]), Number(m[4])];
        return [{ offsets, colour: window.__paint(m[1] ?? '') }];
      });
      const hill = getComputedStyle(paper, '::before'),
        lines = getComputedStyle(paper, '::after'),
        shown = hill.content !== 'none' && hill.content !== 'normal',
        // from the first colour to the last, whatever form the browser writes each in
        colours = hill.backgroundImage.match(/[a-z]+\((?!\d+deg)[^()]*\)/g) ?? [],
        places = (css: CSSStyleDeclaration) => [css.left, css.top, css.width, css.height].join(' ');
      const text1 = el.querySelector('.note-body, .checklist-title, .sec-name .text, .pill .text');
      return {
        classes: [...document.body.classList].filter(c => c.startsWith('cards-')),
        fill: window.__paint(css.backgroundColor),
        cardColour: window.__paint(body.getPropertyValue(colour)),
        panel: window.__paint(body.getPropertyValue('--surface')),
        shadows,
        splash: shown
          ? {
              box: {
                left: Number.parseFloat(hill.left),
                top: Number.parseFloat(hill.top),
                w: Number.parseFloat(hill.width),
                h: Number.parseFloat(hill.height),
                cardW: el.offsetWidth,
                cardH: el.offsetHeight,
              },
              own: window.__paint(getComputedStyle(el).getPropertyValue('--card-splash')),
              fill: window.__paint(colours[0] ?? ''),
              end: window.__paint(colours.at(-1) ?? ''),
              radius: hill.borderTopRightRadius,
              lines: places(lines) === places(hill) ? 'in the same box' : places(lines),
              cut: hill.maskImage.startsWith('url(') && lines.maskImage.startsWith('url('),
            }
          : null,
        ink: text1 ? window.__paint(getComputedStyle(text1).color) : [0, 0, 0, 0],
        panelInk: window.__paint(body.getPropertyValue('--ink')),
      };
    },
    [id, colour] as const,
  );

export const same = (a: Rgba, b: Rgba, why: string) =>
  assert.ok(
    a.slice(0, 3).every((v, i) => Math.abs(v - (b[i] ?? 0)) <= 1),
    `${why}: ${a.slice(0, 3).join(',')} is not ${b.slice(0, 3).join(',')}`,
  );
export const has = (l: Look, offsets: [number, number, number]) =>
  l.shadows.some(s => s.offsets.every((v, i) => v === offsets[i]));
const lum = ([r, g, b]: Rgba) => {
  const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
export const LIGHT: [number, number, number] = [-7, -7, 11];
const SHADE: [number, number, number] = [1, 1, 4];

// the lit side is lighter than the shade, and each is drawn at the card's own offsets, in a raised look
export const lifted = (l: Look, why: string) => {
  assert.ok(has(l, LIGHT), `${why}: the light falls from the top left (${JSON.stringify(l.shadows)})`);
  assert.ok(has(l, SHADE), `${why}: the shade falls to the bottom right`);
  const hi = l.shadows.find(s => s.offsets.every((v, i) => v === LIGHT[i])),
    lo = l.shadows.find(s => s.offsets.every((v, i) => v === SHADE[i]));
  assert.ok(hi && lo && lum(hi.colour) > lum(lo.colour), `${why}: the light is lighter than the shade`);
};
export const flatDrawn = (l: Look, why: string) => {
  assert.deepStrictEqual(l.classes, [], `${why}: nothing on <body> asks for a card style`);
  assert.ok(!has(l, LIGHT) && !has(l, SHADE), `${why}: no light and shade (${JSON.stringify(l.shadows)})`);
  assert.strictEqual(l.splash, null, `${why}: no splash`);
};
// the splash sits in the paper's top right corner in its own colour, darker towards the corner: `w` by `h` px, at most 60% of the
// card's width and 80% of its height, and a doc's as tall as the doc. In a light look a card's own colour starts lighter (`lighter`)
export const splashed = (l: Look, colour: Rgba, why: string, size = { w: 114, h: 98, tall: 0.8 }, lighter = false) => {
  const { splash } = l;
  assert.ok(splash, `${why}: has a splash`);
  const { box } = splash,
    near = (got: number, want: number, what: string) =>
      assert.ok(Math.abs(got - want) <= 0.5, `${why}: the splash's ${what} is ${got}, not ${want}`);
  near(box.w, Math.min(size.w, box.cardW * 0.6), 'width');
  near(box.h, Math.min(size.h, box.cardH * size.tall), 'height');
  near(box.left + box.w, box.cardW, 'right edge');
  near(box.top, 0, 'top edge');
  assert.strictEqual(splash.lines, 'in the same box', `${why}: its two lines are beside it`);
  assert.ok(splash.cut, `${why}: both are cut to their shape`);
  assert.notStrictEqual(Number.parseFloat(splash.radius), 0, `${why}: it takes the paper's round corner`);
  same(splash.own, colour, `${why}: the splash is the card's colour`);
  if (lighter) assert.ok(lum(splash.fill) > lum(colour) * 1.3, `${why}: it starts lighter than that`);
  else same(splash.fill, colour, `${why}: it starts as that colour`);
  assert.ok(lum(splash.end) < lum(splash.fill), `${why}: and darker towards the corner`);
};
export const hex = (c: Rgba) =>
  `#${c
    .slice(0, 3)
    .map(v => Math.round(v).toString(16).padStart(2, '0'))
    .join('')}`;

export const MODES = [
  { mode: 'light', settings: { theme: 'light', lightTheme: 'default' } },
  { mode: 'dark', settings: { theme: 'dark', darkTheme: 'default' } },
] as const;

// every part of a note and of a list that draws words, against what is behind it: the card's paper, or a chip's own fill over it
export type Part = { part: string; fg: Rgba; bg: Rgba };
export const parts = (page: Page, id: string, selectors: Record<string, string>): Promise<Part[]> =>
  page.evaluate(
    ([id, selectors]) => {
      const card = document.querySelector(`#cards [data-id="${id}"]`),
        paper = card?.querySelector(':scope > .card-paper');
      if (!card || !paper) throw new Error(`no card ${id}`);
      type Colour = [number, number, number, number];
      const over = (top: Colour, under: Colour): Colour => [
        top[0] * top[3] + under[0] * (1 - top[3]),
        top[1] * top[3] + under[1] * (1 - top[3]),
        top[2] * top[3] + under[2] * (1 - top[3]),
        1,
      ];
      const underneath = window.__paint(getComputedStyle(paper).backgroundColor);
      return Object.entries(selectors).map(([part, sel]) => {
        const el = card.querySelector(sel);
        if (!(el instanceof Element)) throw new Error(`${id} has no ${sel}`);
        const chip = el.matches('.due, .card-label, .ntags i'),
          bg = chip ? over(window.__paint(getComputedStyle(el).backgroundColor), underneath) : underneath;
        return { part, fg: over(window.__paint(getComputedStyle(el).color), bg), bg };
      });
    },
    [id, selectors] as const,
  );

// A colour the page names, as it paints
export const named = (page: Page, name: string): Promise<Rgba> =>
  page.evaluate(n => window.__paint(getComputedStyle(document.body).getPropertyValue(n)), name);

// A doc is a short pill, and always Snow: in Splash its colour is Snow's, as tall as the pill, with the marker that it holds words clear
// of it.
export const docInSplash = async (page: Page, mode: string, fill: string) => {
  const doc = await look(page, 'd1', fill),
    why = `${mode} a doc`;
  assert.deepStrictEqual(doc.classes, ['cards-splash'], `${why}: <body> says Splash`);
  lifted(doc, why);
  same(doc.fill, doc.panel, `${why} is the panel's colour`);
  same(doc.ink, doc.panelInk, `${why}: its words are the panel's`);
  splashed(doc, await named(page, '--splash-white'), why, { w: 82, h: Number.POSITIVE_INFINITY, tall: 1 });
  const room = await page.evaluate(() => {
    const content = document.querySelector('#cards [data-id="d1"] > .card-content'),
      pill = content?.querySelector('.pill');
    if (!content || !pill) throw new Error('no doc');
    return [content, pill].reduce((sum, e) => sum + Number.parseFloat(getComputedStyle(e).paddingRight), 0);
  });
  assert.strictEqual(room, 40, `${why}: its words and the marker that it has some end 40 px from its right edge`);
};
