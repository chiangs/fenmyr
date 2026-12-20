// A column of panels is never cut off at its end (#1041). In a raised look both columns run to the bottom of the window, and the
// shortcut hints stay fixed at its bottom left, under the left one, so a panel that reaches them is drawn over them. A column whose
// panels do not fit scrolls by the wheel, with no bar, since it lets a press through to the board and a bar on it could not be dragged.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const board: Board = {
  id: 'b',
  name: 'B',
  cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' }],
  links: [],
  tray: [],
  palette: [
    { hex: '#e5e9e5', name: 'main' },
    { hex: '#0c0f14', name: 'second' },
    { hex: '#f4845f', name: 'shadow' },
  ],
  view: { x: 300, y: 200, z: 1 },
};

type Seen = {
  panels: string[];
  scrolls: boolean;
  bar: string;
  boxBottom: number;
  vh: number;
  frameIn: number;
  // with the column scrolled to its end: how far the last panel's bottom and its shade reach, and with it scrolled to its start the first
  last: { bottom: number; shade: number };
  first: { top: number; shade: number };
  box: { top: number; bottom: number };
  fits: boolean;
  keys: { shown: boolean; top: number; bottom: number; left: number; inside: boolean } | null;
  // the panels that lie over the hints, scrolled to the column's end, and those of them the hints are drawn over
  hintsUnder: string[];
  hintsOnTop: string[];
  lastEdge: number;
};

// What a column shows at its two ends. The shade of a panel is read as the page computes it, so a change to the recipe is held to the
// room without this test naming a number.
async function seen(page: Page, id: string): Promise<Seen> {
  return page.evaluate(i => {
    const col = document.getElementById(i);
    if (!col) throw new Error(`no #${i}`);
    const all = [...col.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e.checkVisibility());
    const panels = all.filter(e => !e.classList.contains('keys'));
    const first = panels[0],
      last = panels[panels.length - 1];
    if (!first || !last) throw new Error(`#${i} has no panel`);
    const reach = (el: HTMLElement, edge: 'top' | 'bottom') => {
      const out: string[] = [];
      let depth = 0,
        from = 0;
      const shadow = getComputedStyle(el).boxShadow;
      [...shadow].forEach((ch, n) => {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && depth === 0) {
          out.push(shadow.slice(from, n));
          from = n + 1;
        }
      });
      out.push(shadow.slice(from));
      return Math.max(
        0,
        ...out
          .filter(l => !l.includes('inset'))
          .map(l => (l.replace(/\w+\([^)]*\)/g, '').match(/-?[\d.]+px/g) ?? []).map(Number.parseFloat))
          .map(([, y = 0, blur = 0, spread = 0]) => (edge === 'top' ? -y : y) + blur + spread),
      );
    };
    const hints = document.getElementById('keys');
    const rect = (el: Element) => el.getBoundingClientRect();
    col.scrollTop = 0;
    const firstTop = rect(first).top,
      boxTop = rect(col).top;
    col.scrollTop = col.scrollHeight;
    const shown = hints?.checkVisibility() ? hints : null;
    const k = shown ? rect(shown) : null;
    const s = getComputedStyle(col);
    const hintsUnder: string[] = [],
      hintsOnTop: string[] = [];
    const out = {
      panels: panels.map(p => p.dataset.box || p.id),
      scrolls: col.scrollHeight > col.clientHeight,
      bar: s.scrollbarWidth,
      boxBottom: rect(col).bottom,
      vh: innerHeight,
      frameIn: parseFloat(getComputedStyle(document.body).getPropertyValue('--frame-in')) || 0,
      last: { bottom: rect(last).bottom, shade: reach(last, 'bottom') },
      first: { top: firstTop, shade: reach(first, 'top') },
      box: { top: boxTop, bottom: rect(col).bottom },
      fits: false,
      keys: hints
        ? {
            shown: !!k,
            top: k?.top ?? 0,
            bottom: k?.bottom ?? 0,
            left: k?.left ?? 0,
            inside: hints.parentElement === col,
          }
        : null,
      hintsUnder,
      hintsOnTop,
      lastEdge: rect(last).bottom,
    };
    if (k)
      for (const p of panels) {
        const r = rect(p),
          top = Math.max(r.top, k.top),
          bottom = Math.min(r.bottom, k.bottom),
          left = Math.max(r.left, k.left),
          right = Math.min(r.right, k.right);
        if (bottom - top < 4 || right - left < 4) continue;
        hintsUnder.push(p.dataset.box || p.id);
        if (document.elementFromPoint((left + right) / 2, (top + bottom) / 2)?.closest('#keys'))
          hintsOnTop.push(p.dataset.box || p.id);
      }
    // with nothing to scroll, every panel is in the window as it stands
    col.scrollTop = 0;
    out.fits = !out.scrolls && all.every(p => rect(p).top >= 0 && rect(p).bottom <= innerHeight);
    return out;
  }, id);
}

const c = checks();

for (const [name, layout, pick, reaches] of [
  ['Board colours last on the left', { left: ['layers', 'colors'], right: ['tray', 'zoom'] }, 'colors', false],
  [
    'Zoom last on the left, after Board colours',
    { left: ['layers', 'colors', 'zoom'], right: ['tray'] },
    'colors',
    false,
  ],
  // long enough to reach the hints, so a panel lies over them
  ['Unsorted on the left too', { left: ['layers', 'tray', 'colors'], right: ['zoom'] }, 'colors', true],
] as const) {
  const l = await launch({
    boards: [board],
    open: 'b',
    settings: { theme: 'light', lightTheme: 'fog', keys: true, layout },
  });
  const { page } = l;
  try {
    await installPaint(page);
    const size = async (h: number) => {
      await l.app.evaluate(({ BrowserWindow }, height) => BrowserWindow.getAllWindows()[0]?.setSize(1440, height), h);
      await still(page);
    };
    const fold = async (folded: boolean) => {
      await page.evaluate(
        ([key, want]) => {
          const box = document.querySelector(`.box[data-box="${key}"]`);
          const button = box?.querySelector('.mini');
          if (box && button instanceof HTMLElement && box.classList.contains('min') !== want) button.click();
        },
        [pick, folded] as const,
      );
      await still(page);
    };

    for (const h of [900, 560])
      for (const folded of [false, true]) {
        const where = `${name}, ${h}px tall, Board colours ${folded ? 'folded' : 'open'}`;
        await c.check(
          `${where}: no panel is cut off, and a column that has to scroll draws no bar it could not be dragged by`,
          async () => {
            await size(h);
            await fold(folded);
            for (const col of ['side', 'sideR']) {
              const s = await seen(page, col);
              assert.ok(s.boxBottom >= s.vh, `#${col} runs to the bottom of the window: ${s.boxBottom} of ${s.vh}`);
              assert.ok(
                s.last.bottom <= s.vh,
                `#${col}: the last panel (${s.panels.at(-1)}) ends in the window: ${s.last.bottom} of ${s.vh}`,
              );
              assert.ok(
                s.last.bottom + s.last.shade <= s.box.bottom,
                `#${col}: and so does its shade: ${s.last.bottom} and ${s.last.shade} of ${s.box.bottom}`,
              );
              assert.ok(s.first.top >= 0, `#${col}: the first panel starts in the window: ${s.first.top}`);
              assert.ok(
                s.first.top - s.first.shade >= s.box.top,
                `#${col}: with its light: ${s.first.top} less ${s.first.shade}`,
              );
              if (s.scrolls) {
                // the column lets a press through to the board, so a bar on it could not be dragged: it scrolls by the wheel
                assert.strictEqual(s.bar, 'none', `#${col} scrolls with no bar`);
              } else assert.ok(s.fits, `#${col} has nothing to scroll, so every panel is in the window`);
            }
          },
        );

        await c.check(
          `${where}: the hints stay at the bottom left of the window, under the left column's panels`,
          async () => {
            await size(h);
            await fold(folded);
            const s = await seen(page, 'side');
            if (h <= 800) {
              assert.ok(!s.keys?.shown, 'a window this short does not show the hints');
              return;
            }
            assert.ok(s.keys?.shown, 'the hints are shown');
            assert.ok(!s.keys.inside, 'they are not in the column, so they do not move with it');
            assert.deepStrictEqual(
              [s.keys.left, s.vh - s.keys.bottom],
              [22 + s.frameIn, 14 + s.frameIn],
              'they sit at the bottom left of the window, where they always have',
            );
            // the column runs to the window's bottom (the first check), so a panel that reaches the hints is drawn over them
            assert.deepStrictEqual(s.hintsOnTop, [], `a panel that reaches them is drawn over them: ${s.hintsUnder}`);
            if (reaches && !folded)
              assert.ok(
                s.hintsUnder.length > 0,
                `this column is long enough to reach them: ${s.last.bottom} and ${s.keys.top}`,
              );
            assert.ok(
              s.panels.at(-1) === (layout.left.at(-1) ?? ''),
              `the last panel is ${layout.left.at(-1)}: ${s.panels}`,
            );
          },
        );
      }
    await c.check(
      `${name}: the hints go with Home and with the Hide button, and the column then runs to the window's bottom`,
      async () => {
        await size(900);
        await fold(false);
        await page.evaluate(() => window.__fenmyr.openHome());
        await still(page);
        const under = await page.evaluate(() => {
          const r = document.getElementById('keys')?.getBoundingClientRect();
          return r ? !!document.elementFromPoint(r.left + 10, r.top + 10)?.closest('#keys') : false;
        });
        assert.ok(!under, 'Home is drawn over the board, and over the hints with it');
        await page.evaluate(() => document.getElementById('homeClose')?.click());
        await still(page);
        assert.ok((await seen(page, 'side')).keys?.shown, 'back on the board they are back');
        const ink = await page.evaluate(() =>
          ['keys', 'keysX'].map(id => getComputedStyle(document.getElementById(id) ?? document.body).color),
        );
        assert.strictEqual(ink[1], ink[0], "the × is the hints' own ink, not a fainter one that can hardly be seen");
        await page.click('#keysX');
        await still(page);
        const s = await seen(page, 'side');
        assert.ok(!s.keys?.shown, 'hidden with ×');
        assert.ok(s.last.bottom <= s.vh && s.boxBottom >= s.vh, 'and the last panel is the end of the column');
      },
    );
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// A look that does not draw its panels raised keeps the hints where they were: fixed at the bottom left, with the column stopping
// above them
{
  const l = await launch({
    boards: [board],
    open: 'b',
    settings: { theme: 'light', lightTheme: 'clear', keys: true },
  });
  try {
    await c.check(
      'Clear: the hints float at the bottom left and the column stops above them, as they did',
      async () => {
        const seen = await l.page.evaluate(() => {
          const keys = document.getElementById('keys'),
            side = document.getElementById('side');
          if (!keys || !side) throw new Error('no hints or column');
          return {
            position: getComputedStyle(keys).position,
            keysTop: keys.getBoundingClientRect().top,
            columnBottom: side.getBoundingClientRect().bottom,
            vh: innerHeight,
          };
        });
        assert.strictEqual(seen.position, 'absolute');
        assert.ok(
          seen.columnBottom < seen.vh - 100,
          `the column stops well above the window's bottom: ${JSON.stringify(seen)}`,
        );
      },
    );
  } finally {
    await l.close();
  }
}
c.done();
console.log('COLUMN ENDS OK');
