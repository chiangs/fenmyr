// Bold, Italic, Underline and Strikethrough, all chosen, each read as their own letter on the accent, light or dark. A rule
// left from an old size picker filled the `<i>` in a chosen button of the group with the bar's ink in every dark look, for
// the dots that picker drew, so a chosen Italic was a thick bar rather than a slanted I.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { quiet } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' } },
  { name: 'Default dark', settings: { theme: 'dark' } },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' } },
] as const;
const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' };
const cards = [{ ...note, bold: true, italic: true, under: true, strike: true }];
const board = { id: 'b', name: 'B', cards, links: [], wires: [], tray: [], view: { x: 300, y: 200, z: 1 } };
const c = checks();

for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...look.settings } });
  const { page } = l;
  try {
    await installPaint(page);
    await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
    await quiet(page);
    await c.check(`${look.name}: each chosen style's letter has no fill of its own`, async () => {
      const glyphs = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('#selbar [data-ts]')].map(b => {
          const g = b.firstElementChild;
          return {
            name: b.dataset.ts ?? '',
            on: b.classList.contains('on'),
            fill: g ? window.__paint(getComputedStyle(g).backgroundColor)[3] : -1,
          };
        }),
      );
      assert.deepStrictEqual(
        glyphs.map(g => g.name),
        ['bold', 'italic', 'under', 'strike'],
        'the four styles are on the bar',
      );
      for (const g of glyphs) {
        assert.ok(g.on, `${g.name} is chosen`);
        assert.strictEqual(g.fill, 0, `${g.name}'s letter is drawn on the button's fill, not on a block of its own`);
      }
    });
  } finally {
    await l.close();
  }
}
c.done();
