// What tests/softPatterns.ts and tests/softStates.ts read off a raised look: its tokens as the page computes them, the rows of a
// well with their insets and the reach of their shade, the surfaces that kept a squircle, and what a row draws and says now.
import type { Page } from 'playwright';
import { hexOf } from '../../src/web/ui/color.ts';
import { type Board, launch } from './launch.ts';
import { installPaint } from './paint.ts';
import { still } from './settled.ts';

const note = (id: string, text: string) => ({
  id,
  type: 'note',
  x: 0,
  y: 0,
  w: 220,
  h: 120,
  r: 0,
  color: 'butter',
  text,
});
const board: Board = {
  id: 'b1',
  name: 'Beta testing with a very long name that has to end in dots',
  folder: 'f1',
  cards: [note('n', 'A note')],
  links: [],
  tray: [
    note('t1', 'another'),
    note('t2', 'another one, long enough to run on to a second line of words'),
    note('t3', 'random'),
  ],
  palette: [
    { hex: '#e5e9e5', name: 'main' },
    { hex: '#0c0f14', name: 'second' },
    { hex: '#f4845f', name: 'shadow' },
  ],
  view: { x: 300, y: 200, z: 1 },
};
const others: Board[] = [
  { ...board, id: 'b2', name: 'Untitled board', folder: 'f2', tray: [], palette: [] },
  { ...board, id: 'b3', name: 'Untitled board', folder: 'f2', tray: [], palette: [] },
  { ...board, id: 'loose', name: 'My first board', folder: undefined, tray: [], palette: [] },
];

// the two raised looks the patterns are held in, a light one and a dark one
export const LOOKS = [
  { name: 'Fog light', settings: { theme: 'light', lightTheme: 'fog' } },
  { name: 'Default dark', settings: { theme: 'dark' } },
] as const;

// a project, two folders and a long-named open board, with ideas in Unsorted and colours on the board
export async function open(settings: Record<string, unknown>) {
  const l = await launch({ boards: [board, ...others], open: 'b1', settings: { keys: false, ...settings } });
  await installPaint(l.page);
  await l.page.evaluate(async () => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Beta', open: true }],
      folders: [
        { id: 'f1', name: 'Boards', project: 'p1', open: true },
        { id: 'f2', name: 'New folder', project: 'p1', open: true },
      ],
      order: {},
    });
    await window.__fenmyr.refreshBoards();
  });
  await still(l.page);
  return l;
}

export type Tokens = {
  full: number;
  panel: number;
  menu: number;
  well: number;
  pad: number;
  row: number;
  cell: number;
  gap: number;
  scrollW: number;
  pill: number;
};

// The tokens as the page computes them, through a probe element, so a calc() is the radius a surface gets. A probe that is
// round under --corner is what proves --corner is round.
export async function tokens(page: Page): Promise<Tokens & { corner: string; round: string }> {
  return page.evaluate(() => {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:-99px;top:-99px;width:1px;height:1px';
    // the lag run delays every change, so the probe takes none, or it would read each token before it lands
    el.style.setProperty('transition', 'none', 'important');
    document.body.append(el);
    const radius = (name: string) => {
      el.style.borderRadius = `var(${name})`;
      return Number.parseFloat(getComputedStyle(el).borderTopLeftRadius);
    };
    const size = (name: string) => {
      el.style.width = `var(${name}, 0px)`;
      return Number.parseFloat(getComputedStyle(el).width);
    };
    el.style.setProperty('corner-shape', 'var(--corner)');
    const corner = getComputedStyle(el).getPropertyValue('corner-shape');
    el.style.setProperty('corner-shape', 'round');
    const round = getComputedStyle(el).getPropertyValue('corner-shape');
    const out = {
      corner,
      round,
      full: radius('--r-full'),
      panel: radius('--panel-r'),
      menu: radius('--menu-r'),
      well: radius('--well-r'),
      pad: 0,
      row: radius('--row-r'),
      cell: radius('--cell-r'),
      gap: size('--panel-gap'),
      scrollW: size('--scroll-w'),
      pill: size('--scroll-pill'),
    };
    // after the sizes: a box is never narrower than its padding, so a gap of 12 px would read as 24
    el.style.padding = 'var(--well-pad)';
    out.pad = Number.parseFloat(getComputedStyle(el).paddingTop);
    el.remove();
    return out;
  });
}

// The space between one panel and the next down each column of widgets: the left column's panels, and the tools with the panels
// under them on the right. Each is a distance between a panel's bottom and the next one's top, in the page's pixels.
export async function panelGaps(page: Page): Promise<{ left: number[]; right: number[] }> {
  return page.evaluate(() => {
    const boxes = (parent: Element | null) =>
      [...(parent?.children ?? [])]
        .filter(
          (e): e is HTMLElement => e instanceof HTMLElement && e.checkVisibility() && !e.classList.contains('keys'),
        )
        .map(e => e.getBoundingClientRect());
    const between = (rects: DOMRect[]) =>
      rects.slice(1).map((r, i) => Math.round((r.top - (rects[i]?.bottom ?? 0)) * 10) / 10);
    const tools = document.getElementById('tools')?.getBoundingClientRect();
    return {
      left: between(boxes(document.getElementById('side'))),
      right: between([...(tools ? [tools] : []), ...boxes(document.getElementById('sideR'))]),
    };
  });
}

// How many inset layers the look's --inset-shadow has: its shade, its light and, in a dark look, the wash over the inside. A test that
// says something is pressed in holds it to the look's own shadow and not to a number, so a deeper well is a change to the token.
export async function wellLayers(page: Page): Promise<number> {
  return page.evaluate(() => {
    const el = document.createElement('div');
    el.style.boxShadow = 'var(--inset-shadow)';
    document.body.append(el);
    const layers = getComputedStyle(el).boxShadow.split('inset').length - 1;
    el.remove();
    return layers;
  });
}

export type WellRow = {
  selector: string;
  radius: number;
  left: number;
  right: number;
  reachL: number;
  reachR: number;
};

// Each row of a well: its radius, how far in from the well's padding box it sits on each side, and how far its own outer shadow
// reaches to the left and the right, from the shadow the page computes
export async function rowsIn(page: Page, well: string, rows: string): Promise<WellRow[]> {
  return page.evaluate(
    ([wellSel, rowSel]) => {
      const w = document.querySelector(wellSel);
      if (!w) throw new Error(`no ${wellSel}`);
      const wr = w.getBoundingClientRect();
      const ws = getComputedStyle(w);
      const layers = (shadow: string) => {
        const out: string[] = [];
        let depth = 0;
        let from = 0;
        [...shadow].forEach((ch, i) => {
          if (ch === '(') depth++;
          if (ch === ')') depth--;
          if (ch === ',' && depth === 0) {
            out.push(shadow.slice(from, i));
            from = i + 1;
          }
        });
        out.push(shadow.slice(from));
        return out
          .filter(l => !l.includes('inset'))
          .map(l => (l.replace(/\w+\([^)]*\)/g, '').match(/-?[\d.]+px/g) ?? []).map(Number.parseFloat))
          .map(([x = 0, , blur = 0, spread = 0]) => ({ x, blur, spread }));
      };
      return [...w.querySelectorAll(rowSel)]
        .filter(el => el.checkVisibility())
        .map(el => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          const found = layers(s.boxShadow);
          return {
            selector: `${rowSel} "${(el.textContent ?? '').trim().slice(0, 16)}"`,
            radius: Number.parseFloat(s.borderTopLeftRadius),
            left: Math.round((r.left - wr.left - Number.parseFloat(ws.borderLeftWidth)) * 10) / 10,
            right: Math.round((wr.right - r.right - Number.parseFloat(ws.borderRightWidth)) * 10) / 10,
            reachL: Math.max(0, ...found.map(l => -l.x + l.blur + l.spread)),
            reachR: Math.max(0, ...found.map(l => l.x + l.blur + l.spread)),
          };
        });
    },
    [well, rows] as const,
  );
}

// The surfaces off the board that draw a shadow or a fill with a corner other than round: a card keeps its squircle, since it
// is the board's own
export async function strayCorners(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const el = document.createElement('div');
    el.style.setProperty('corner-shape', 'round');
    document.body.append(el);
    const round = getComputedStyle(el).getPropertyValue('corner-shape');
    el.remove();
    const out: string[] = [];
    for (const e of document.querySelectorAll('body *')) {
      if (e instanceof SVGElement || e.closest('svg, .card, .wire-label, #wires, #ghost, .goo, canvas')) continue;
      if (!e.checkVisibility()) continue;
      const s = getComputedStyle(e);
      if (!(Number.parseFloat(s.borderTopLeftRadius) > 0)) continue;
      const fills = window.__paint(s.backgroundColor)[3] > 0 || s.boxShadow !== 'none' || s.backgroundImage !== 'none';
      const shape = s.getPropertyValue('corner-shape');
      if (fills && shape !== round) {
        const name = `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${[...e.classList].join('.')}`;
        out.push(`${name} ${s.borderTopLeftRadius} ${shape}`);
      }
    }
    return out;
  });
}

type Word = { word: string; ink: number[]; fill: number[] };
export type Look = { ink: number[]; fill: number[]; shadow: string; weight: string; words: Word[] };

// What an element draws and says at this moment: its shadow, and each word it holds with the colour it is drawn in and the fill
// behind it (the layers behind it laid over each other, down to the first opaque one)
export async function looks(page: Page, selector: string, nth = 0): Promise<Look> {
  return page.evaluate(
    ([sel, n]) => {
      const el = document.querySelectorAll(sel)[n];
      if (!el) throw new Error(`no ${sel} ${n}`);
      const over = (top: number[], under: number[]) =>
        under.map((u, i) => (top[i] ?? 0) * (top[3] ?? 1) + u * (1 - (top[3] ?? 1)));
      const fillOf = (node: Element) => {
        const layers: number[][] = [];
        for (let e: Element | null = node; e; e = e.parentElement) {
          const c = window.__paint(getComputedStyle(e).backgroundColor);
          layers.push(c);
          if (c[3] >= 1) break;
        }
        return layers.reverse().reduce((under, c) => over(c, under), [255, 255, 255, 1]);
      };
      const words: Word[] = [];
      const walk = (node: Element) => {
        for (const c of node.childNodes) {
          if (c.nodeType === 3) {
            const word = (c.textContent ?? '').trim();
            if (!word) continue;
            const fill = fillOf(node);
            words.push({ word, ink: over(window.__paint(getComputedStyle(node).color), fill), fill });
          } else if (c instanceof Element) {
            const s = getComputedStyle(c);
            if (s.display !== 'none' && s.visibility !== 'hidden' && c.getBoundingClientRect().width > 0) walk(c);
          }
        }
      };
      walk(el);
      const s = getComputedStyle(el);
      return { ink: window.__paint(s.color), fill: fillOf(el), shadow: s.boxShadow, weight: s.fontWeight, words };
    },
    [selector, nth] as const,
  );
}

export const hex = ([r = 0, g = 0, b = 0]: readonly number[]) => hexOf([r, g, b]);

// Where a control sits, to say that a row of them runs left to right without touching
export const left = (page: Page, selector: string) =>
  page.evaluate(sel => document.querySelector(sel)?.getBoundingClientRect().left ?? Number.NaN, selector);
export const right = (page: Page, selector: string) =>
  page.evaluate(sel => document.querySelector(sel)?.getBoundingClientRect().right ?? Number.NaN, selector);
