// With Glass chosen, what is solid over the board (Settings, setup, the menus and the dialogs) has the colour of the theme in
// every light theme, the one the raised look gives it, and a panel colour of a person's own too. It was white in all of them.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { THEMES, themeName } from '../src/web/settings/themes.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const POPUPS = ['set-panel', 'ob-panel', 'capture', 'cpop', 'row-menu', 'tdlg', 'sb-pop', 'tag-pop'],
  LIGHT = THEMES.filter(t => t.mode === 'light' && t.surface === 'raised').map(themeName),
  note = { id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 100, r: 0, text: 'x', color: 'butter' },
  boards = [{ id: 'b', name: 'B', cards: [note], links: [], tray: [] }];

// each kind of popup's fill, read from an empty one put on the page, so none has to be opened
const fills = async (page: Page) => {
  await still(page);
  return page.evaluate(
    names =>
      names.map(name => {
        const popup = document.body.appendChild(document.createElement('div'));
        popup.className = name;
        const fill = window.__paint(getComputedStyle(popup).backgroundColor).join();
        popup.remove();
        return `${name} ${fill}`;
      }),
    POPUPS,
  );
};
const panels = (page: Page, v: 'glass' | 'own') => page.locator(`#panelsSeg [data-v="${v}"]`).click();

const c = checks();
for (const [name, colors] of [
  ["the theme's colour", { light: {}, dark: {} }],
  ["a person's own panel colour", { light: { panel: '#cfe3ff' }, dark: {} }],
] as const) {
  const l = await launch({ boards, open: 'b', settings: { theme: 'light', colors } }),
    { page } = l;
  await installPaint(page);
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  for (const theme of LIGHT)
    await c.check(`${theme}: a popup has ${name} with Glass, as with Raised`, async () => {
      await page.click(`#themeLight [data-v="${theme}"]`);
      await panels(page, 'own');
      const raised = await fills(page);
      await panels(page, 'glass');
      assert.ok(await page.evaluate(() => document.body.classList.contains('glass-panels')), 'Glass is on');
      assert.deepStrictEqual(await fills(page), raised);
      assert.ok(!raised.some(f => f.includes(' 255,255,255')), `none of them is white (${raised[0]})`);
    });
  await l.close();
}
c.done();
