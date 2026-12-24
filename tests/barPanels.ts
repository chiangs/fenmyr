// Each row of a stacked selection bar is a panel of its own: the bar draws nothing, and each row is drawn as a one-row bar is
// in the same look (its fill, glass, corner, padding, height and shadow) in every look, with its shadow under every row's
// controls. tests/barPanelRows.ts has the rows' size, the room beside a short row and the gap between two rows.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { barRowsPage } from './support/barRowsKit.ts';
import { board } from './support/barSelections.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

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

// what a panel is drawn with, as the page computes it: the bar itself when it is one row, else a row (by its place) and the plate
// under it that draws its shadow, and the layers a glass panel draws behind its controls
const paint = (page: Page, row: number | null) =>
  page.evaluate((row): Record<string, unknown> => {
    const bar = document.getElementById('selbar'),
      el = row === null ? bar : bar?.querySelectorAll(':scope > .sb-row')[row],
      under = row === null ? bar : el?.querySelector(':scope > .sb-plate');
    if (!el || !under) throw new Error(`no panel ${row}`);
    const s = getComputedStyle(el),
      before = getComputedStyle(el, '::before'),
      after = getComputedStyle(el, '::after');
    return {
      corner: [s.borderRadius, s.getPropertyValue('corner-shape')],
      padding: s.padding,
      height: s.height,
      ground: getComputedStyle(under).backgroundColor,
      shadow: getComputedStyle(under).boxShadow,
      // the blur and the fill, which a raised or solid look draws without a blur
      before: [before.content, before.backdropFilter],
      after: [after.content, after.backgroundColor, after.backgroundImage, after.backdropFilter],
    };
  }, row);

const bare = (page: Page) =>
  page.evaluate(() => {
    const bar = document.getElementById('selbar');
    if (!bar) throw new Error('no bar');
    const s = getComputedStyle(bar);
    return {
      stacked: bar.classList.contains('sb-stacked'),
      fill: [s.backgroundColor, s.backgroundImage],
      shadow: s.boxShadow,
      padding: s.padding,
      blur: [getComputedStyle(bar, '::before').content, getComputedStyle(bar, '::after').content],
    };
  });

const c = checks();
for (const look of LOOKS) {
  if (look.scheme)
    fs.copyFileSync(
      path.join(import.meta.dirname, 'fixtures/caelestia', `${look.scheme}.json`),
      path.join(state, 'caelestia', 'scheme.json'),
    );
  const l = await launch({
    boards: [board],
    open: 'every',
    settings: { ...look.settings, caelestia: !!look.scheme },
    env: { XDG_STATE_HOME: state },
  });
  const kit = barRowsPage(l);
  try {
    if (look.scheme) await l.page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
    await kit.resize(1440, 900);
    await kit.view(300, 300);
    await kit.select(['swatch']);
    await c.check(`${look.name}: a bar of one row is the panel the rows are drawn as`, async () => {
      const one = await kit.layoutOf('the swatch');
      assert.strictEqual(one.rows.length, 1, 'the swatch takes one row');
      const bar = await paint(l.page, null);
      await kit.resize(1100, 800);
      await kit.view(300, 300);
      await kit.select(THREE);
      const got = await kit.layoutOf('three notes');
      assert.ok(got.rows.length > 1, `three notes stack: ${got.rows.length} rows`);
      const stacked = await bare(l.page);
      assert.strictEqual(stacked.stacked, true, 'the bar is stacked');
      assert.deepStrictEqual(
        [stacked.fill, stacked.shadow, stacked.padding, stacked.blur],
        [['rgba(0, 0, 0, 0)', 'none'], 'none', '0px', ['none', 'none']],
        'a stacked bar draws nothing itself: no fill, shadow, padding or glass layers',
      );
      for (const n of [0, got.rows.length - 1])
        assert.deepStrictEqual(
          await paint(l.page, n),
          bar,
          `row ${n + 1} is drawn as a one-row bar is in ${look.name}`,
        );
    });
    await c.check(`${look.name}: a row's shadow is under the controls of every row`, async () => {
      // the plates and the glass of every row are in the bar's one stacking context, below every control, so no row's shadow
      // falls on another's controls
      const order = await l.page.evaluate(() => {
        const bar = document.getElementById('selbar');
        if (!bar) throw new Error('no bar');
        const z = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo).zIndex;
        return [...bar.querySelectorAll(':scope > .sb-row')].map(row => ({
          row: getComputedStyle(row).position,
          plate: z(row.querySelector(':scope > .sb-plate') ?? row),
          glass: [z(row, '::before'), z(row, '::after')],
          context: getComputedStyle(row).isolation,
        }));
      });
      for (const o of order)
        assert.ok(Number(o.plate) < Number(o.glass[0]), `the plate is under the glass: ${JSON.stringify(o)}`);
      assert.ok(
        order.every(o => o.context === 'auto'),
        'a row is no stacking context of its own, which would draw its shadow over the next row',
      );
    });
    assert.deepStrictEqual(l.errors, [], `${look.name}: no page errors`);
  } finally {
    await l.close();
  }
}
fs.rmSync(state, { recursive: true, force: true });
c.done();
console.log('BAR PANELS OK');
