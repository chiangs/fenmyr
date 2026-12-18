// In a raised look the window is a well: a rim of the board's colour runs round its edge, and the panels, the toolbar, the
// title and Myra's pill rest inside it, clear of the rim. Clear and the glass panels have no rim and keep their places.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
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
        cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 140, r: 0, color: 'white', text: 'a note' }],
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
      const rim = getComputedStyle(document.body, '::after');
      const box = (el: Element | null) => {
        const r = el?.getBoundingClientRect();
        return r ? { l: r.left, t: r.top, r: innerWidth - r.right, b: innerHeight - r.bottom } : null;
      };
      return {
        native: document.documentElement.classList.contains('native'),
        rim: rim.content !== 'none' && rim.boxShadow.includes('inset') ? parseFloat(rim.top) : null,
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
