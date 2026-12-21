// What tests/softDraw.ts reads off the drawing bar in a raised look: its parts, the shadows and shapes of its tools and swatches
// with the colour each layer paints, and how far a shadow reaches. A shadow is split into its layers, and a pseudo-element is read
// where the page draws it.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { quiet, still } from './settled.ts';

export const PAD = 12;
export const GAP = 12;

export type Box = { l: number; t: number; r: number; b: number };
export type Layer = { inset: boolean; x: number; y: number; blur: number; spread: number; colour: number[] };

// Everything a check below reads, in one pass so the numbers belong to one moment. A shadow is split into its layers with the colour
// each paints, and a pseudo-element is read where the page draws it.
export const read = (page: Page) =>
  page.evaluate(() => {
    const q = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`no ${sel}`);
      return el;
    };
    const rect = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    const layers = (shadow: string): Layer[] => {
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
        .filter(l => l.trim() !== 'none')
        .map(l => {
          const [x = 0, y = 0, blur = 0, spread = 0] = (l.match(/-?[\d.]+px/g) ?? []).map(Number.parseFloat);
          return {
            inset: l.includes('inset'),
            x,
            y,
            blur,
            spread,
            colour: window.__paint(l.replace(/-?[\d.]+px|inset/g, '').trim()),
          };
        });
    };
    const body = getComputedStyle(document.body);
    const token = (name: string) => window.__paint(body.getPropertyValue(name));
    const bar = q('#drawbar');
    const bs = getComputedStyle(bar);
    const track = q('#drawbar .db-tools');
    const piece = getComputedStyle(track, '::before');
    const swatches = [...document.querySelectorAll<HTMLElement>('#dbColors > button')].map(b => {
      return {
        ink: b.dataset.ink ?? '',
        on: b.classList.contains('on'),
        box: rect(b),
        radius: Number.parseFloat(getComputedStyle(b).borderTopLeftRadius),
        disc: layers(getComputedStyle(b).boxShadow),
        // the colour it is filled with, and its own ink
        fill: window.__paint(getComputedStyle(b).backgroundColor),
        own: window.__paint(getComputedStyle(b).getPropertyValue('--sw')),
      };
    });
    const done = q('#drawbar .db-done');
    const ds = getComputedStyle(done);
    return {
      bar: {
        box: rect(bar),
        radius: Number.parseFloat(bs.borderTopLeftRadius),
        pad: [bs.paddingTop, bs.paddingRight, bs.paddingBottom, bs.paddingLeft].map(Number.parseFloat),
      },
      parts: {
        done: rect(done),
        tools: rect(track),
        size: rect(q('#drawbar .db-size')),
        colours: rect(q('#dbColors')),
      },
      done: {
        radius: Number.parseFloat(ds.borderTopLeftRadius),
        height: done.getBoundingClientRect().height,
        lift: layers(ds.boxShadow),
      },
      track: {
        radius: Number.parseFloat(getComputedStyle(track).borderTopLeftRadius),
        shadow: layers(getComputedStyle(track).boxShadow),
        pad: Number.parseFloat(getComputedStyle(track).paddingLeft),
      },
      piece: {
        shadow: layers(piece.boxShadow),
        left: Number.parseFloat(piece.left),
        width: Number.parseFloat(piece.width),
        // a translate stays a percentage of the piece's own width until it is painted
        slide: (() => {
          const x = (piece.translate === 'none' ? '0px' : piece.translate).split(' ')[0] ?? '0px';
          return x.endsWith('%') ? (Number.parseFloat(x) / 100) * Number.parseFloat(piece.width) : Number.parseFloat(x);
        })(),
      },
      tools: [...document.querySelectorAll<HTMLElement>('#drawbar .db-tool')].map(b => ({
        tool: b.dataset.pen ?? '',
        on: b.classList.contains('on'),
        box: rect(b),
        ink: window.__paint(getComputedStyle(b).color),
      })),
      swatches,
      panel: token('--raised-fill'),
      mark: token('--accent-mark'),
      edge: token('--field-edge'),
      accentText: token('--accent-text'),
    };
  });

export const w = (b: Box) => b.r - b.l;
export const h = (b: Box) => b.b - b.t;
export const near = (a: number, b: number, what: string, within = 0.6) =>
  assert.ok(Math.abs(a - b) <= within, `${what}: ${a.toFixed(2)} against ${b.toFixed(2)}`);
// how far a shadow's layers reach beyond the box on one side (a negative x or y is the light's side)
export const reach = (shadow: Layer[], side: 'top' | 'right' | 'bottom' | 'left') =>
  Math.max(
    0,
    ...shadow
      .filter(l => !l.inset)
      .map(l => {
        const d = { top: -l.y, right: l.x, bottom: l.y, left: -l.x }[side];
        return d + l.blur + l.spread;
      }),
  );

export async function draw(page: Page) {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.keyboard.press('p');
  await page.waitForFunction(() => document.getElementById('drawbar')?.checkVisibility());
  await still(page);
  await page.mouse.move(700, 600);
  await quiet(page);
}
export const pick = async (page: Page, selector: string) => {
  await page.click(selector);
  await page.mouse.move(700, 600);
  await quiet(page);
};
