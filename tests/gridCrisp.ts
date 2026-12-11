// The board's grid snaps to device pixels in the real page, at 1 and at 2 device pixels per CSS pixel, at every zoom: the
// mask's tile and origin are whole in device pixels, and the mask is the drawing for that density and tile (a 1x one drawn
// in the tile's own pixels, a 2x one on the grid's spacing). The window moving to a screen of another density is the page's
// devicePixelRatio changing, which the grid, the cursor preview and the picker in Settings follow without a reload. The
// smallest and largest Grid size are as crisp as the default.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { DEFAULT_GRID, GRID_SIZES } from '../src/web/canvas/gridTile.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 9000, y: 9000, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

type Grid = {
  dpr: number;
  size: number;
  at: number[];
  mask: string;
  preview: string;
  previewSize: number;
  glyph: string;
};

const read = (page: Page) =>
  page.evaluate((): Grid => {
    const grid = document.getElementById('grid'),
      preview = document.getElementById('curPrev'),
      glyph = document.querySelector<HTMLElement>('#gridShapes [data-gshape="cross"] i');
    if (!grid || !preview || !glyph) throw new Error('the grid, the preview or the picker is missing');
    const px = (v: string) => Number.parseFloat(v);
    return {
      dpr: devicePixelRatio,
      size: px(grid.style.maskSize),
      at: grid.style.maskPosition.split(' ').map(px),
      mask: grid.style.getPropertyValue('--gm'),
      preview: preview.style.getPropertyValue('--gm'),
      previewSize: px(preview.style.getPropertyValue('--gs')),
      glyph: glyph.style.getPropertyValue('--gm'),
    };
  });

const zoomTo = async (page: Page, z: number, x: number) => {
  await page.evaluate(
    ([z, x]: [number, number]) => {
      const { view, applyView } = window.__fenmyr;
      view.z = z;
      view.x = x;
      view.y = x / 3;
      applyView();
    },
    [z, x] satisfies [number, number],
  );
};

const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-3;
const drawn = (mask: string) =>
  decodeURIComponent(mask.replace(/^url\("data:image\/svg\+xml,/, '').replace(/"\)$/, ''));

const l = await launch({ boards: [board], open: 'b', settings: { gridShape: 'cross' } });
const c = checks();
try {
  const { page } = l;
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  const cdp = await l.app.context().newCDPSession(page);
  // a real move to another screen resizes the window's CSS pixels too; the emulation reports a change of density only with a resize
  let width = 1440;
  const density = async (factor: number) => {
    width += 1;
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height: 900,
      deviceScaleFactor: factor,
      mobile: false,
    });
    await page.waitForFunction(f => devicePixelRatio === f, factor);
  };

  const sweep = async (dpr: number, spacing = DEFAULT_GRID) => {
    for (const [z, x] of [
      [0.5, 300],
      [0.83, 301.4],
      [1, 300],
      [1.1, 17.3],
      [1.2, -42.6],
      [1.37, 300.5],
      [1.75, 8.1],
      [2.3, 99.9],
    ] as const) {
      await zoomTo(page, z, x);
      const g = await read(page);
      assert.strictEqual(g.dpr, dpr, 'the density asked for');
      assert.ok(whole(g.size * dpr), `zoom ${z}: the tile, ${g.size} px, is whole in device pixels`);
      const min = (spacing * 5) / 7,
        max = (spacing * 10) / 7;
      assert.ok(g.size >= min - 1e-9 && g.size <= max + 1e-9, `zoom ${z}: and between ${min} and ${max}`);
      for (const p of g.at) assert.ok(whole(p * dpr), `zoom ${z}: the origin, ${p} px, is on a whole device pixel`);
      const svg = drawn(g.mask);
      if (dpr < 2)
        assert.ok(svg.includes(`width="${Math.round(g.size * dpr)}"`), `zoom ${z}: drawn in the tile's own pixels`);
      else assert.ok(svg.includes(`viewBox="0 0 ${spacing} ${spacing}"`), `zoom ${z}: drawn on the spacing`);
    }
  };

  await c.check('at 1 device pixel per CSS pixel the tile, the origin and the drawing are whole pixels', () =>
    sweep(1),
  );
  let one: Grid;
  await c.check('the preview and the picker draw the same shape as the board', async () => {
    await zoomTo(page, 1, 300);
    one = await read(page);
    assert.strictEqual(one.mask, one.preview, 'the preview is the board at zoom 1');
    assert.strictEqual(one.previewSize, DEFAULT_GRID, 'at the spacing');
    assert.notStrictEqual(one.glyph, one.mask, 'the picker draws it larger, so in its own pixels');
  });

  await c.check(
    'moving to a screen of 2 device pixels per CSS pixel redraws the grid, the preview and the picker',
    async () => {
      await density(2);
      await page.waitForFunction(() => {
        const mask = document.getElementById('grid')?.style.getPropertyValue('--gm') ?? '';
        return !decodeURIComponent(mask).includes('crispEdges');
      });
      await quiet(page);
      await sweep(2);
      await zoomTo(page, 1, 300);
      const two = await read(page);
      assert.strictEqual(two.preview, two.mask, 'the preview follows');
      assert.ok(drawn(two.glyph).includes(`viewBox="0 0 ${DEFAULT_GRID} ${DEFAULT_GRID}"`), 'and so does the picker');
      assert.notStrictEqual(two.glyph, one.glyph, 'which no longer draws what it drew at 1');
    },
  );

  await c.check('and back to 1 redraws them again', async () => {
    await density(1);
    await page.waitForFunction(() => {
      const mask = document.getElementById('grid')?.style.getPropertyValue('--gm') ?? '';
      return decodeURIComponent(mask).includes('crispEdges');
    });
    await quiet(page);
    await sweep(1);
    await zoomTo(page, 1, 300);
    assert.strictEqual((await read(page)).glyph, one.glyph, 'the picker draws what it drew before');
  });

  await c.check('a density of 1.5 draws in whole pixels too', async () => {
    await density(1.5);
    await page.waitForFunction(() => devicePixelRatio === 1.5);
    await quiet(page);
    await sweep(1.5);
  });

  const sizeTo = async (px: number) => {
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
    await quiet(page);
  };
  for (const { px } of [GRID_SIZES[0], GRID_SIZES[4]])
    await c.check(
      `at the ${px} px Grid size the grid is as crisp at 1, 1.5 and 2, and the preview follows`,
      async () => {
        await sizeTo(px);
        for (const dpr of [1.5, 1, 2]) {
          await density(dpr);
          await quiet(page);
          await sweep(dpr, px);
          await zoomTo(page, 1, 300);
          // the preview is drawn again when the page hears of the new density
          await page.waitForFunction(() => {
            const mask = (id: string) => document.getElementById(id)?.style.getPropertyValue('--gm');
            return mask('curPrev') === mask('grid');
          });
          const g = await read(page);
          assert.strictEqual(g.previewSize, px, `at ${dpr}: the preview's tile is the size`);
          assert.strictEqual(g.preview, g.mask, `at ${dpr}: and draws the board's own mask`);
        }
        await density(1.5);
      },
    );
  assert.deepStrictEqual(l.errors, [], 'no page errors');
  c.done();
} finally {
  await l.close();
}
console.log('gridCrisp: ok');
