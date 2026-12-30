// A raised panel's shadow is not cut off at the edge of the column that holds it (#1041). Each column of widgets scrolls, and a
// scrolling box clips whatever is painted past its padding, so the shade of a panel stopped dead where the column ended. Here the
// column's own box is held to reach past every panel, on every side, as far as the widest shadow the panel draws does, with the
// column scrolled to its top and to its bottom, where the first panel's light and the last panel's shade are the ones at risk.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const board: Board = {
  id: 'b',
  name: 'B',
  cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' }],
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};

type Reach = { left: number; top: number; right: number; bottom: number };

// How far each column's box reaches past its panels, and how far the shadow the first, the last and every panel draws does. The
// shadow is read as the page computes it, so a change to the recipe is held to the room without this test naming a number.
async function measure(page: Page, column: string, end: 'top' | 'bottom') {
  return page.evaluate(
    ([id, at]) => {
      const side = document.getElementById(id);
      if (!side) throw new Error(`no #${id}`);
      const panels = [...side.children].filter(
        (el): el is HTMLElement => el instanceof HTMLElement && el.checkVisibility(),
      );
      const first = panels[0],
        last = panels[panels.length - 1];
      if (!first || !last) throw new Error(`#${id} has no panel`);
      side.scrollTop = at === 'top' ? 0 : side.scrollHeight;
      // the layers of a box-shadow, each as its offsets, blur and spread; the colour is a function with commas of its own
      const layers = (shadow: string) => {
        const out: string[] = [];
        let depth = 0,
          from = 0;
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
          .map(([x = 0, y = 0, blur = 0, spread = 0]) => ({ x, y, blur, spread }));
      };
      const reach = (el: HTMLElement): Reach => {
        const found = layers(getComputedStyle(el).boxShadow);
        const past = (f: (l: { x: number; y: number; blur: number; spread: number }) => number) =>
          Math.max(0, ...found.map(l => f(l) + l.blur + l.spread));
        return { left: past(l => -l.x), top: past(l => -l.y), right: past(l => l.x), bottom: past(l => l.y) };
      };
      const box = side.getBoundingClientRect(),
        want = panels.map(reach),
        most = (k: keyof Reach) => Math.max(...want.map(w => w[k])),
        f = first.getBoundingClientRect(),
        l = last.getBoundingClientRect();
      return {
        // the room each side gives, and the reach each needs
        have: {
          left: Math.min(...panels.map(p => p.getBoundingClientRect().left - box.left)),
          top: f.top - box.top,
          right: Math.min(...panels.map(p => box.right - p.getBoundingClientRect().right)),
          bottom: box.bottom - l.bottom,
        },
        need: { left: most('left'), top: reach(first).top, right: most('right'), bottom: reach(last).bottom },
        scrolls: side.scrollHeight > side.clientHeight,
        panels: panels.length,
        shadow: getComputedStyle(first).boxShadow,
      };
    },
    [column, end] as const,
  );
}

const c = checks();
for (const finish of ['smooth', 'matte'] as const) {
  const l = await launch({ boards: [board], open: 'b', settings: { theme: 'light', matte: finish === 'matte' } });
  try {
    // short enough that the left column has more panels than it can show, so it scrolls
    await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 460));
    await still(l.page);

    for (const [name, column] of [
      ['left column', 'side'],
      ['right column', 'sideR'],
    ] as const) {
      for (const end of ['top', 'bottom'] as const) {
        await c.check(
          `${finish}, ${name} scrolled to its ${end}: its box reaches past every panel as far as the shadow does`,
          async () => {
            const m = await measure(l.page, column, end);
            assert.ok(m.panels > 0, 'it has panels');
            assert.ok(
              m.need.right > 20 && m.need.bottom > 20,
              `the shadow reaches further than the 20 px a column once kept (${m.shadow})`,
            );
            for (const side of ['left', 'right'] as const)
              assert.ok(
                m.have[side] >= m.need[side],
                `${side}: ${m.have[side]} px of room for a shadow that reaches ${m.need[side]}`,
              );
            const edge = end === 'top' ? 'top' : 'bottom';
            assert.ok(
              m.have[edge] >= m.need[edge],
              `${edge}: ${m.have[edge]} px of room for a shadow that reaches ${m.need[edge]}`,
            );
          },
        );
      }
    }
    await c.check(
      `${finish}, the left column does scroll in a short window, so the scrolled ends are the ones read`,
      async () => {
        assert.ok((await measure(l.page, 'side', 'bottom')).scrolls, 'it overflows');
      },
    );
    await c.check(
      `${finish}, the font list reaches past its chosen row as far as the row's light and shade do`,
      async () => {
        await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 900));
        await still(l.page);
        await l.page.evaluate(() => window.__fenmyr.selectOnly(['n']));
        await l.page.click('#selbar [data-sbfont]');
        await still(l.page);
        const { room, shadow } = await l.page.evaluate(() => {
          const row = document.querySelector('#fontPop .dp-row.on'),
            list = row?.closest('.dp-scroll');
          if (!row || !list) throw new Error('no chosen font in the list');
          const r = row.getBoundingClientRect(),
            b = list.getBoundingClientRect();
          return {
            room: { left: r.left - b.left, top: r.top - b.top, right: b.left + list.clientWidth - r.right },
            shadow: getComputedStyle(row).boxShadow,
          };
        });
        assert.notStrictEqual(shadow, 'none', 'the chosen row is raised');
        // a chip's light is 2 px out with a blur of 3, and its shade 2 px with one of 5 (tools/themes-css.ts); a blur has all but
        // gone by four fifths of its reach
        assert.ok(room.left >= 5 && room.top >= 4 && room.right >= 7, `it is cut: ${JSON.stringify(room)}`);
      },
    );
  } finally {
    await l.close();
  }
}
c.done();
