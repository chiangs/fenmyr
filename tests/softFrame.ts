// In a raised look the window is a well: a rim of the board's colour runs round its edge, and the panels, the toolbar, the
// title and Myra's pill rest inside it, clear of the rim, the columns as far from it on each side and at the top. Clear and the glass panels have no rim and keep their places.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

// how far inside the rim's inner edge what rests at the window's edges sits, at the least
const CLEAR = 8;

const c = checks();
for (const [name, settings, raised] of [
  ['Default light', { theme: 'light' }, true],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }, true],
  ['Clear', { theme: 'light', lightTheme: 'clear' }, false],
  ['Glass panels', { theme: 'dark', glassPanels: true }, false],
] as const) {
  const l = await launch({
    boards: [
      {
        id: 'b',
        name: 'Rim',
        cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 900, h: 140, r: 0, color: 'white', text: 'a note' }],
        links: [],
        tray: [],
        view: { x: 300, y: 200, z: 1 },
      },
    ],
    open: 'b',
    settings,
  });
  try {
    await still(l.page);
    const seen = await l.page.evaluate(() => {
      // the band in the board's colour, and the well's shade under the columns
      const rim = getComputedStyle(document.body, '::after'),
        shade = getComputedStyle(document.body, '::before');
      const box = (el: Element | null) => {
        const r = el?.getBoundingClientRect();
        return r ? { l: r.left, t: r.top, r: innerWidth - r.right, b: innerHeight - r.bottom } : null;
      };
      return {
        native: document.documentElement.classList.contains('native'),
        rim: rim.content !== 'none' && shade.boxShadow.includes('inset') ? parseFloat(rim.top) : null,
        left: box(document.querySelector('#side > .box')),
        tools: box(document.getElementById('tools')),
        title: box(document.querySelector('.top')),
        pill: box(document.getElementById('mPill')),
      };
    });
    if (raised) {
      await c.check(`${name}: a rim runs round the window`, () => {
        assert.ok(seen.rim !== null && seen.rim > 0, `the rim: ${JSON.stringify(seen)}`);
      });
      await c.check(`${name}: what rests at the window's edges sits inside the rim, clear of it`, () => {
        const inner = (seen.rim ?? 0) + CLEAR;
        const { left, tools, title, pill } = seen;
        assert.ok(left && tools && title && pill, `everything is up: ${JSON.stringify(seen)}`);
        const near = {
          'the left column’s left': left.l,
          'the left column’s top': left.t,
          'the toolbar’s top': tools.t,
          'the toolbar’s right': tools.r,
          'the title’s top': title.t,
          'Myra’s pill’s bottom': pill.b,
        };
        const onRim = Object.entries(near).filter(([, at]) => at < inner);
        assert.deepStrictEqual(onRim, [], `each sits ${inner} px or more from the window's edge`);
      });
      await c.check(
        `${name}: the columns sit as far inside the rim on the right as on the left, and as far from the top`,
        () => {
          const { left, tools } = seen;
          assert.ok(left && tools, 'both columns are up');
          assert.deepStrictEqual([tools.r, left.t, tools.t], [left.l, left.l, left.l], JSON.stringify(seen));
        },
      );
      await c.check(
        `${name}: the title's pill, drawn over a card, is level with the columns' tops and throws no light`,
        async () => {
          await l.page.evaluate(() => {
            window.__fenmyr.view.y = -40;
            window.__fenmyr.applyView();
          });
          // the title checks what is under it as the board is drawn, so the pointer moving over the board draws it again
          await eventually(
            async () => {
              await l.page.mouse.move(700 + Math.random() * 20, 500);
              return l.page.evaluate(() => {
                const t = document.querySelector('.top');
                return { covered: !!t?.classList.contains('covered'), top: t?.getBoundingClientRect().top };
              });
            },
            { covered: true, top: seen.left?.t },
          );
          // it rests in the well like the columns' widgets, so it draws their shade and throws no light over the card
          await still(l.page);
          const lit = await l.page.evaluate(() => {
            const shadow = getComputedStyle(document.querySelector('.top.covered') ?? document.body).boxShadow,
              parts: string[] = [];
            let depth = 0,
              from = 0;
            [...shadow].forEach((ch, i) => {
              if (ch === '(') depth++;
              if (ch === ')') depth--;
              if (ch === ',' && depth === 0) {
                parts.push(shadow.slice(from, i).trim());
                from = i + 1;
              }
            });
            parts.push(shadow.slice(from).trim());
            return parts.filter(p => {
              const colour = /^\w+\([^)]*\)/.exec(p)?.[0] ?? '';
              const [x = 0, y = 0] = p.slice(colour.length).trim().split(/\s+/).map(Number.parseFloat);
              return p !== 'none' && x < 0 && y < 0;
            });
          });
          assert.deepStrictEqual(lit, [], 'the pill throws no light, a shadow up and to the left');
        },
      );
    } else {
      await c.check(`${name}: no rim, and the left column and the toolbar keep their places`, () => {
        assert.strictEqual(seen.rim, null, 'no rim');
        const top = seen.native ? 38 : 14;
        assert.deepStrictEqual([seen.left?.l, seen.left?.t, seen.tools?.t], [14, top, top]);
      });
    }
  } finally {
    await l.close();
  }
}
c.done();
