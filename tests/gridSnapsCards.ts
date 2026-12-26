// With Snap to the grid on, a note made by a double-click lands on the grid: both corners are a whole number of grid
// spacings from the board's origin, wherever it is clicked and at any zoom, so cards sit on the same tiles the grid draws.
// That holds at the default size and at the smallest and largest in Settings → Appearance → Cards and grid → Grid size, and
// changing the size leaves the cards already on the board where they were.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { DEFAULT_GRID, GRID_SIZES } from '../src/web/canvas/gridTile.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const far = { id: 'far', type: 'note', x: 9000, y: 9000, w: 220, h: 120, r: 0, color: 'butter', text: 'Far away' },
  board = { id: 'b', name: 'B', cards: [far], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const places = (page: Page) =>
  page.evaluate(() => (window.__fenmyr.curBoard()?.cards ?? []).map(c => ({ id: c.id, x: c.x, y: c.y })));

// the slider moves over the presets' places, as the arrow keys move it
const sizeTo = async (page: Page, px: number) => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  await page.evaluate(
    at => {
      const input = document.querySelector<HTMLInputElement>('#gridSize [data-gsize]');
      if (!input) throw new Error('no Grid size slider');
      input.value = String(at);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    GRID_SIZES.findIndex(s => s.px === px),
  );
  await page.waitForFunction(px => document.getElementById('grid')?.dataset.size === String(px), px);
  await page.click('#setClose');
  await quiet(page);
};

const l = await launch({ boards: [board], open: 'b', settings: { snap: true } });
const c = checks();
try {
  const { page } = l;
  // the board glides to fit its cards as it opens, which would carry the view off where the test puts it
  await quiet(page);
  for (const [k, size] of [DEFAULT_GRID, GRID_SIZES[0].px, GRID_SIZES[4].px].entries()) {
    await c.check(`at ${size} px, notes land on the grid and the ones made before stay put`, async () => {
      const before = await places(page);
      if (size !== DEFAULT_GRID) await sizeTo(page, size);
      assert.deepStrictEqual(await places(page), before, 'changing the size moves no card');
      for (const [z, x, y] of [
        [1, 640, 360],
        [1, 801, 413],
        [1.37, 523, 611],
      ] as const) {
        // each size clicks on its own stretch of the board, clear of the far note and the notes made at the sizes before
        await page.evaluate(
          ([z, x]) => {
            window.__fenmyr.view.z = z;
            window.__fenmyr.view.x = x;
            window.__fenmyr.view.y = 200;
            window.__fenmyr.applyView();
          },
          [z, 300 - 2000 * k] satisfies [number, number],
        );
        await quiet(page);
        await page.mouse.dblclick(x, y);
        await page.keyboard.press('Escape');
        // the selection bar under the new note fades out, and the next double-click must not land on it
        await quiet(page);
        const made = (await places(page)).at(-1);
        assert.ok(made && !before.some(b => b.id === made.id), `a note was made at zoom ${z}`);
        assert.strictEqual(made.x % size, 0, `zoom ${z}: x ${made.x} is a whole number of ${size} px spacings`);
        assert.strictEqual(made.y % size, 0, `zoom ${z}: y ${made.y} is too`);
        before.push(made);
      }
    });
  }
  assert.deepStrictEqual(l.errors, [], 'no page errors');
  c.done();
} finally {
  await l.close();
}
console.log('gridSnapsCards: ok');
