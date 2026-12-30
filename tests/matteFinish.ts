// The Matte finish, which a new install starts with: the switch in Settings and Alt+F put it on the page and take it off, say so and keep it; every raised theme takes it,
// with its own light, shade and grain, and the grid's shapes are pressed into the board; Clear, Lantern and Glass don't offer it,
// and the key says why there.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { GRID_SHAPES } from '../src/web/canvas/gridLook.ts';
import { THEMES, themeName } from '../src/web/settings/themes.ts';
import { open } from './support/cardLook.ts';
import { checks } from './support/checks.ts';
import { still } from './support/settled.ts';

const matte = (page: Page) => page.evaluate(() => document.body.classList.contains('matte'));
const saved = async (page: Page) =>
  (await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'))).matte;
const said = (page: Page) => page.evaluate(() => window.__fenmyr.said().map(s => s.text));
// presses a control in Settings, which works while the panel is shut
const press = async (page: Page, selector: string) => {
  await page.evaluate(q => document.querySelector<HTMLElement>(q)?.click(), selector);
  await still(page);
};
const SWITCH = '#matteRow [data-set="matte"]';
// a shadow's offsets and blurs, without its colours
const shapes = (shadow: string) => shadow.match(/-?[\d.]+px/g);
const look = (page: Page) =>
  page.evaluate(() => {
    const panel = document.querySelector('#side .vitre, #side.vitre') ?? document.body,
      ground = document.getElementById('ground');
    return {
      shade: getComputedStyle(document.body).getPropertyValue('--rest-shadow'),
      panel: getComputedStyle(panel, '::after').backgroundImage,
      board: ground?.checkVisibility() ? getComputedStyle(ground).backgroundImage : '',
    };
  });

const c = checks();

await c.check('it starts on, and Alt+F and the switch take it off and put it on, say so and keep it', async () => {
  const l = await open({ theme: 'light' });
  try {
    const { page } = l;
    assert.strictEqual(await matte(page), true, 'it starts on');
    await page.keyboard.press('Alt+f');
    await still(page);
    assert.deepStrictEqual([await matte(page), await saved(page)], [false, false], 'Alt+F takes it off and keeps it');
    await page.keyboard.press('Alt+f');
    await still(page);
    assert.deepStrictEqual([await matte(page), await saved(page)], [true, true], 'and puts it on');
    assert.deepStrictEqual(await said(page), ['Finish: Smooth', 'Finish: Matte'], 'one line a press');
    await page.keyboard.press('Shift+Alt+f');
    await still(page);
    assert.strictEqual(await matte(page), true, 'another key held with it does nothing');
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="appearance"]');
    await page.click('#matteRow [data-set="matte"]');
    await still(page);
    assert.strictEqual(await matte(page), false, 'the switch takes it off too');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check(
  'every raised theme takes it, with a shade of its own and a grain on the panels and the board',
  async () => {
    const l = await open({ theme: 'light', matte: false });
    try {
      const { page } = l;
      for (const t of THEMES.filter(o => o.surface === 'raised')) {
        await press(page, `#settings [data-seg="theme"] [data-v="${t.mode}"]`);
        await press(page, `#${t.mode === 'dark' ? 'themeDark' : 'themeLight'} [data-v="${themeName(t)}"]`);
        const smooth = await look(page);
        await press(page, SWITCH);
        const rubber = await look(page);
        await press(page, SWITCH);
        if (t.mode === 'light')
          assert.notStrictEqual(rubber.shade, smooth.shade, `${t.id}: a light look has a deeper shade`);
        else assert.strictEqual(rubber.shade, smooth.shade, `${t.id}: a dark look keeps its own`);
        assert.deepStrictEqual(shapes(rubber.shade), shapes(smooth.shade), `${t.id}: its edges are the smooth ones`);
        assert.match(rubber.panel, /grain(-dark)?\.png/, `${t.id}: a panel has the grain`);
        assert.match(rubber.board, /grain(-dark)?\.png/, `${t.id}: the board has the grain`);
        assert.strictEqual(smooth.board, '', `${t.id}: the smooth board has none`);
      }
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  },
);

await c.check('each grid shape is pressed in with an edge of its own, and None has only the grain', async () => {
  const l = await open({ theme: 'light', matte: true });
  try {
    const { page } = l,
      seen = new Map<string, string>();
    for (const shape of GRID_SHAPES) {
      await press(page, `#gridShapes [data-gshape="${shape}"]`);
      const { board } = await look(page);
      if (shape === 'none') assert.match(board, /^none, url/, 'None: no edges');
      else assert.match(board, /^(radial-gradient|url\("data:image)/, `${shape}: edges are drawn`);
      seen.set(board, shape);
    }
    assert.strictEqual(seen.size, GRID_SHAPES.length, 'no two shapes have the same edges');
  } finally {
    await l.close();
  }
});

await c.check('Clear, Lantern and Glass keep the choice but do not offer or draw it', async () => {
  for (const settings of [
    { theme: 'light', lightTheme: 'clear' },
    { theme: 'dark', darkTheme: 'lantern' },
    { theme: 'light', glassPanels: true },
  ]) {
    const l = await open({ ...settings, matte: true });
    try {
      const { page } = l,
        name = JSON.stringify(settings);
      assert.strictEqual(await matte(page), false, `${name}: not drawn`);
      await page.keyboard.press('Alt+f');
      await still(page);
      assert.deepStrictEqual(await said(page), ['Matte finish needs raised panels'], `${name}: the key says why`);
      assert.strictEqual(await saved(page), true, `${name}: the choice is not touched`);
      assert.strictEqual(
        await page.evaluate(() => document.getElementById('matteRow')?.hidden),
        true,
        `${name}: no row`,
      );
    } finally {
      await l.close();
    }
  }
});

c.done();
console.log('matteFinish ok');
