// A selection bar of several rows is one panel drawn along an outline (src/web/selbar/panel.ts), with the fill, shadow and glass
// of a one-row bar in the same look, in every look: the bar draws nothing itself, its panel has the layers a box has and takes
// its shadow, and the outline drawn for a bar of one row is the box the stylesheet draws, to a pixel or two at its edge, so a
// changed shadow recipe or a changed layer is noticed. tests/barPanelRows.ts has the outline's size and the presses on it, and
// tests/barPanelRedraw.ts has the panel drawn again when the look, a control or typing changes.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { barRowsPage } from './support/barRowsKit.ts';
import { board } from './support/barSelections.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-bar-panels-'));
fs.mkdirSync(path.join(state, 'caelestia'), { recursive: true });

type Look = { name: string; settings: Record<string, unknown>; scheme?: 'white' | 'black' };
const LOOKS: Look[] = [
  { name: 'Default light', settings: { theme: 'light' } },
  { name: 'Default dark', settings: { theme: 'dark' } },
  { name: 'Default light with Glass panels', settings: { theme: 'light', glassPanels: true } },
  { name: 'Default dark with Glass panels', settings: { theme: 'dark', glassPanels: true } },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' } },
  { name: 'Clear with Glass panels', settings: { theme: 'light', lightTheme: 'clear', glassPanels: true } },
  { name: 'Lantern', settings: { theme: 'dark', darkTheme: 'lantern' } },
  { name: 'Lantern with Glass panels', settings: { theme: 'dark', darkTheme: 'lantern', glassPanels: true } },
  { name: 'Fog light', settings: { theme: 'light', lightTheme: 'fog' } },
  { name: 'Fog dark', settings: { theme: 'dark', darkTheme: 'fog' } },
  { name: 'Midsummer', settings: { theme: 'light', lightTheme: 'midsummer' } },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' } },
  { name: 'Caelestia on Default light', settings: { theme: 'light' }, scheme: 'white' },
  { name: 'Caelestia on Default dark', settings: { theme: 'dark' }, scheme: 'black' },
];

const THREE = ['note', 'myranote', 'dated'];

// what a bar draws a look with, as the page computes it: for a box, the bar's own layers, and for a panel, the elements that are
// those layers
const lookOf = (page: Page) =>
  page.evaluate(() => {
    const bar = document.getElementById('selbar');
    if (!bar) throw new Error('no bar');
    const panel = bar.querySelector(':scope > .sb-panel'),
      blur = bar.querySelector(':scope > .sb-panel > .sb-blur'),
      tint = bar.querySelector(':scope > .sb-panel > .sb-tint'),
      s = getComputedStyle(bar),
      first = blur ? getComputedStyle(blur) : getComputedStyle(bar, '::before'),
      second = tint ? getComputedStyle(tint) : getComputedStyle(bar, '::after');
    return {
      panel: !!panel,
      stacked: bar.classList.contains('sb-stacked'),
      // the bar's own paint, which a panel leaves to its layers
      own: [
        s.backgroundColor,
        s.backgroundImage,
        s.boxShadow,
        getComputedStyle(bar, '::before').content,
        getComputedStyle(bar, '::after').content,
      ],
      shadow: getComputedStyle(panel ?? bar).boxShadow,
      shape: s.getPropertyValue('corner-shape'),
      blur: first.backdropFilter,
      tint: [second.backgroundColor, second.backgroundImage, second.backdropFilter],
    };
  });

// How far two screenshots of one place are from each other: the mean of every channel's difference, and the largest
const compare = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async ([one, other]) => {
      const pixels = async (text: string | undefined) => {
        const bytes = Uint8Array.from(atob(text ?? ''), ch => ch.charCodeAt(0)),
          bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' })),
          canvas = new OffscreenCanvas(bitmap.width, bitmap.height),
          g = canvas.getContext('2d');
        if (!g) throw new Error('no canvas');
        g.drawImage(bitmap, 0, 0);
        return g.getImageData(0, 0, bitmap.width, bitmap.height).data;
      };
      const p = await pixels(one),
        q = await pixels(other);
      let sum = 0,
        max = 0,
        n = 0;
      for (let i = 0; i < p.length; i += 4)
        for (let j = 0; j < 3; j++) {
          const d = Math.abs((p[i + j] ?? 0) - (q[i + j] ?? 0));
          sum += d;
          max = Math.max(max, d);
          n++;
        }
      return { mean: sum / n, max, same: p.length === q.length };
    },
    [a.toString('base64'), b.toString('base64')],
  );

const c = checks();
for (const lk of LOOKS) {
  if (lk.scheme)
    fs.copyFileSync(
      path.join(import.meta.dirname, 'fixtures/caelestia', `${lk.scheme}.json`),
      path.join(state, 'caelestia', 'scheme.json'),
    );
  const l = await launch({
    boards: [board],
    open: 'every',
    settings: { ...lk.settings, caelestia: !!lk.scheme },
    env: { XDG_STATE_HOME: state },
  });
  const { page, resize, view, select, frames, layoutOf } = barRowsPage(l);
  try {
    if (lk.scheme) await page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
    await resize(1440, 900);
    await view(330, 300);
    await select(['frame']);
    await frames(6);
    await page.mouse.move(2, 2);
    await still(page);
    const one = await lookOf(page);
    assert.strictEqual((await layoutOf('the screen')).rows.length, 1, `${lk.name}: the screen's bar is one row`);
    assert.strictEqual(one.panel, false, `${lk.name}: a bar of one row has no panel, it is the box`);
    const box = await page.evaluate(() => {
      const r = document.getElementById('selbar')?.getBoundingClientRect();
      if (!r) throw new Error('no bar');
      return { x: Math.max(0, r.x - 50), y: Math.max(0, r.y - 50), width: r.width + 100, height: r.height + 100 };
    });
    const asBox = await page.screenshot({ clip: box });

    await c.check(`${lk.name}: the outline drawn for a bar of one row is the box the stylesheet draws`, async () => {
      await page.evaluate(() => window.__fenmyr.barAsPanel(true));
      await select([]);
      await select(['frame']);
      await frames(6);
      await page.mouse.move(2, 2);
      await still(page);
      assert.strictEqual((await lookOf(page)).panel, true, 'the bar is drawn as a panel');
      const asPanel = await page.screenshot({ clip: box });
      await page.evaluate(() => window.__fenmyr.barAsPanel(false));
      const diff = await compare(page, asBox, asPanel);
      // the two draw the edge of the corner with a different antialiasing, which is a few pixels of a few levels each, and a
      // CI runner's glass differs a little more than a desktop's (0.31 on average and 28 at most). A corner of the wrong
      // shape differs by 37 or more at most, and a panel with no shadow by more than 0.6 on average
      assert.ok(diff.same, 'the pictures are the same size');
      assert.ok(
        diff.mean < 0.5 && diff.max <= 34,
        `the panel differs from the box by ${diff.mean.toFixed(3)} of 255 on average and ${diff.max} at most`,
      );
    });

    await c.check(
      `${lk.name}: a bar of several rows draws nothing itself, and its panel has a box's layers`,
      async () => {
        await resize(1100, 800);
        await view(300, 300);
        await select(THREE);
        await frames(6);
        await still(page);
        assert.ok((await layoutOf('three notes')).rows.length > 1, 'three notes stack');
        const got = await lookOf(page);
        assert.strictEqual(got.stacked && got.panel, true, 'the bar is stacked and has its panel');
        assert.deepStrictEqual(
          got.own,
          ['rgba(0, 0, 0, 0)', 'none', 'none', 'none', 'none'],
          'the bar has no fill, no shadow and no layers of its own',
        );
        assert.strictEqual(got.shadow, one.shadow, `the panel's shadow is a one-row bar's in ${lk.name}`);
        assert.strictEqual(got.blur, one.blur, 'its blur layer is the box blur');
        assert.deepStrictEqual(got.tint, one.tint, 'and its tint layer the box tint');
        assert.strictEqual(got.shape, one.shape, 'in the look’s own corner shape');
      },
    );
    assert.deepStrictEqual(l.errors, [], `${lk.name}: no page errors`);
  } finally {
    await l.close();
  }
}
fs.rmSync(state, { recursive: true, force: true });
c.done();
console.log('BAR PANELS OK');
