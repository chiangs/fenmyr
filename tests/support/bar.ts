// A board for the selection bar's tests, and what they read and do in the page.
import assert from 'node:assert';
import { checks } from './checks.ts';
import { launch } from './launch.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more = {}) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  color: 'white',
  ...more,
});
const board = {
  id: 'bar',
  name: 'Bar',
  cards: [
    at('title', 'bigTitle', 0, -200, 320, 50, { text: 'A title' }),
    at('note', 'note', 0, 0, 220, 140, { name: '', text: 'Plan the week', rich: true, color: 'butter' }),
    at('pic', 'image', 400, 0, 260, 220, { src: 'stamps/myra-happy.png' }),
    at('wf', 'box', 800, 0, 160, 100),
    at('tall', 'note', 1200, -1000, 220, 2400, { name: '', text: 'Tall' }),
    at('ha', 'note', 0, 600, 120, 80, { name: '', text: 'a' }),
    at('hb', 'note', 500, 600, 120, 80, { name: '', text: 'b' }),
    at('va', 'note', 900, 500, 120, 80, { name: '', text: 'c' }),
    at('vb', 'note', 900, 1000, 120, 80, { name: '', text: 'd' }),
    at('s1', 'shape', 1600, 0, 100, 100, { shape: 'rect' }),
    at('s2', 'shape', 1800, 0, 100, 100, { shape: 'rect' }),
  ],
  links: [
    { id: 'h', a: 'ha', b: 'hb', bend: 0 },
    { id: 'v', a: 'va', b: 'vb', bend: 0 },
  ],
  tray: [],
  view: { x: 0, y: 0, z: 1 },
};

export type Edges = { l: number; t: number; r: number; b: number };

export async function openBar() {
  const l = await launch({ boards: [board], open: 'bar' });
  const { page } = l;
  const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const still = async () => {
    await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('moving'));
    await frames();
  };
  const view = async (x: number, y: number, z = 1) => {
    await page.evaluate(
      v => {
        Object.assign(window.__fenmyr.view, v);
        window.__fenmyr.applyView();
      },
      { x, y, z },
    );
    await still();
  };
  const select = async (ids: string[]) => {
    await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
    await frames();
  };
  // The bar fades in after a gesture, so a test that reads whether it is up waits for that first.
  const barUp = () =>
    page.waitForFunction(() => {
      const bar = document.getElementById('selbar');
      return !!bar?.checkVisibility() && getComputedStyle(bar).opacity === '1';
    });
  const selectWire = async (id: string) => {
    await page.evaluate(id => window.__fenmyr.selectWire(id), id);
    await frames();
  };
  const cardOf = (id: string) =>
    page.evaluate(id => {
      const c = window.__fenmyr.board.cards.find(c => c.id === id);
      return c
        ? {
            x: c.x,
            h: c.h,
            cropEdit: 'cropEdit' in c,
            bold: 'bold' in c && !!c.bold,
            italic: 'italic' in c && !!c.italic,
          }
        : null;
    }, id);
  const focused = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      if (!(a instanceof HTMLElement)) return null;
      if (a.closest('#selbar'))
        return `bar:${a.dataset.ts ?? a.dataset.pop ?? a.dataset.sb ?? a.dataset.crop ?? a.dataset.wb ?? a.tagName}`;
      return a.closest('.card')?.getAttribute('data-id') ?? a.tagName;
    });
  // the bar, a card and the turn dot on screen, and the edges of what covers the board
  const shape = (id = '') =>
    page.evaluate(id => {
      const edges = (el: Element | null | undefined) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { l: r.left, t: r.top, r: r.right, b: r.bottom };
      };
      const bar = document.getElementById('selbar'),
        dot = document.getElementById('mrot'),
        widgets = (side: string) =>
          [...(document.getElementById(side)?.children ?? [])].filter(c => c.checkVisibility()),
        header = [document.querySelector('.top'), document.getElementById('saved')];
      return {
        bar: edges(bar),
        shown: !!bar?.checkVisibility({ opacityProperty: true }),
        inDock: !!bar?.closest('#dock'),
        tools: !!document.getElementById('tools')?.checkVisibility(),
        card: edges(document.querySelector(`#cards [data-id="${id}"]`)),
        dot: dot?.checkVisibility() ? edges(dot) : null,
        leftWidgets: Math.max(...widgets('side').map(w => w.getBoundingClientRect().right)),
        header: Math.max(...header.map(h => h?.getBoundingClientRect().bottom ?? 0)),
      };
    }, id);
  const c = checks({
    after: async () => {
      await page.mouse.up();
      await page.keyboard.up('Space');
      await page.keyboard.up('Control');
    },
  });
  const done = async (ok: string) => {
    const errors = [...l.errors];
    await l.close();
    c.done();
    assert.deepStrictEqual(errors, []);
    console.log(ok);
  };
  return { l, page, frames, still, view, select, selectWire, barUp, cardOf, focused, shape, check: c.check, done };
}

export const near = (actual: number | undefined, expected: number, what: string) =>
  assert.ok(actual !== undefined && Math.abs(actual - expected) <= 1, `${what}: ${actual} is not ${expected}`);

type Columns = {
  w: number;
  side: Edges | null;
  panel: Edges | null;
  tray: Edges | null;
  draw: Edges | null;
  wire: Edges | null;
};
/** Where a bar between the columns centres when it wants to be at `want`: 12 px clear of the left column's panels (`side`),
 *  and of the right column, the tools panel and a mode card beside it, whatever their height, as the frame the bars are
 *  placed in has it. */
export function between(g: Columns, bar: Edges, want: number) {
  const half = (bar.r - bar.l) / 2,
    right = Math.min(g.w, ...[g.panel, g.tray, g.draw, g.wire].filter(e => e !== null).map(e => e.l)) - 12 - half;
  return Math.max((g.side?.r ?? 0) + 12 + half, Math.min(want, right));
}
