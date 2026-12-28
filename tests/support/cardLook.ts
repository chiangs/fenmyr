// What tests/cardStyle.ts reads: a board with a note, a list, a doc, a section and a kanban, and what a card's paper draws as it
// paints (its fill and shadows, the dot's box, its words), with the checks on it that Flat, Raised and Splash share.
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
export type Look = {
  classes: string[];
  fill: Rgba;
  // a card's colour, as the page names it, for the fill to be told from the panel's
  cardColour: Rgba;
  panel: Rgba;
  shadows: { offsets: [number, number, number]; colour: Rgba }[];
  dot: {
    shown: boolean;
    w: string;
    h: string;
    top: string;
    right: string;
    radius: string;
    fill: Rgba;
    ring: string;
  } | null;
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
      const before = getComputedStyle(paper, '::before'),
        shown = before.content !== 'none' && before.content !== 'normal';
      const text1 = el.querySelector('.note-body, .checklist-title, .sec-name .text, .pill .text');
      return {
        classes: [...document.body.classList].filter(c => c.startsWith('cards-')),
        fill: window.__paint(css.backgroundColor),
        cardColour: window.__paint(body.getPropertyValue(colour)),
        panel: window.__paint(body.getPropertyValue('--surface')),
        shadows,
        dot: shown
          ? {
              shown,
              w: before.width,
              h: before.height,
              top: before.top,
              right: before.right,
              radius: before.borderRadius,
              fill: window.__paint(before.backgroundColor),
              ring: before.boxShadow,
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
  assert.strictEqual(l.dot, null, `${why}: no dot`);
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

// A doc is a short pill, and always Snow: in Splash its dot is a ring, level with its words, with the marker that it holds words clear of it.
export const docInSplash = async (page: Page, mode: string, fill: string) => {
  // a doc is a short pill, and always Snow: its dot is a ring, level with its words, with the marker that it holds words clear of it
  const doc = await look(page, 'd1', fill);
  assert.deepStrictEqual(doc.classes, ['cards-splash'], `${mode} a doc: <body> says Splash`);
  lifted(doc, `${mode} a doc`);
  same(doc.fill, doc.panel, `${mode} a doc is the panel's colour`);
  same(doc.ink, doc.panelInk, `${mode} a doc: its words are the panel's`);
  assert.ok(doc.dot, `${mode} a doc has a dot`);
  assert.strictEqual(doc.dot.fill[3], 0, `${mode} a doc: a ring, not a fill`);
  assert.ok(doc.dot.ring.includes('inset') && doc.dot.ring.includes('1.5px'), `${mode} a doc: drawn 1.5 px wide`);
  assert.deepStrictEqual(
    [doc.dot.w, doc.dot.h, doc.dot.right, doc.dot.radius],
    ['10px', '10px', '13px', '50%'],
    `${mode} a doc: the dot is 10 px, 13 px in from the right`,
  );
  const level = await page.evaluate(() => {
    const card = document.querySelector('#cards [data-id="d1"]'),
      paper = card?.querySelector(':scope > .card-paper'),
      content = card?.querySelector(':scope > .card-content'),
      pill = card?.querySelector('.pill');
    if (!paper || !content || !pill) throw new Error('no doc');
    if (!(paper instanceof HTMLElement)) throw new Error('no doc paper');
    // layout pixels, since the board is fitted to the window; the lift is a share of the dot's own height
    const dot = getComputedStyle(paper, '::before'),
      height = Number.parseFloat(dot.height),
      shift = dot.translate.split(' ')[1] ?? '0px',
      lift = shift.endsWith('%') ? (Number.parseFloat(shift) / 100) * height : Number.parseFloat(shift);
    return {
      centre: Number.parseFloat(dot.top) + lift + height / 2,
      middle: paper.offsetHeight / 2,
      // how far in from the paper's right edge the marker that the doc has words ends, and where the ring begins
      marker:
        Number.parseFloat(getComputedStyle(content).paddingRight) +
        Number.parseFloat(getComputedStyle(pill).paddingRight),
      ring: Number.parseFloat(dot.right) + Number.parseFloat(dot.width),
    };
  });
  assert.ok(
    Math.abs(level.centre - level.middle) <= 1,
    `${mode} a doc: the ring is level with its words (${level.centre} of ${level.middle})`,
  );
  assert.ok(
    level.marker >= level.ring + 6,
    `${mode} a doc: the marker that it has words ends ${level.marker} px in, clear of the ring (${level.ring})`,
  );
};
