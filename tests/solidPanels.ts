// Clear and Lantern show the toolbar's frosted glass solid, and Settings, Appearance, Accessibility, Solid panels lets a
// person have the glass back. The toolbar is read as it paints: its blur layer (::before) has a backdrop filter only while
// it is glass, and its fill layer (::after) is opaque only while it is solid. A theme without the option has no
// Accessibility section, and the system's own wish for less transparency wins over the setting.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

// what the toolbar's two glass layers draw: the blur behind it and how much of its own fill shows
const toolbar = async (page: Page) => {
  await still(page);
  return page.evaluate(() => {
    const tools = document.querySelector('#tools');
    if (!tools) throw new Error('no toolbar');
    const [, , , alpha = 0] = window.__paint(getComputedStyle(tools, '::after').backgroundColor);
    return { blur: getComputedStyle(tools, '::before').backdropFilter, alpha };
  });
};
const solid = async (page: Page, why: string) => {
  const { blur, alpha } = await toolbar(page);
  assert.strictEqual(blur, 'none', `${why}: nothing is blurred behind the toolbar`);
  assert.strictEqual(alpha, 1, `${why}: its fill is opaque`);
};
const glass = async (page: Page, why: string) => {
  const { blur, alpha } = await toolbar(page);
  assert.ok(blur.includes('blur'), `${why}: the board is blurred behind the toolbar (${blur})`);
  assert.ok(alpha > 0 && alpha < 1, `${why}: its fill lets the board through (alpha ${alpha})`);
};

const l = await launch({ boards: [board], open: 'b', settings: { theme: 'light', lightTheme: 'clear' } });
try {
  const { page } = l;
  await installPaint(page);
  const section = page.locator('#settings #setAccess');
  const row = page.locator('#settings label.set-row', { hasText: 'Solid panels' });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}').solidPanels);

  await solid(page, 'Clear to begin with');

  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  assert.strictEqual(await section.isVisible(), true, 'Clear has an Accessibility section');
  assert.strictEqual(await row.isVisible(), true, 'with a Solid panels row in it');
  assert.strictEqual(await row.locator('input').isChecked(), true, 'which is on');

  // a person turns it off in Settings
  await row.click();
  assert.strictEqual(await row.locator('input').isChecked(), false, 'clicking the row turns it off');
  assert.strictEqual(await saved(), false, 'and it is kept');
  await glass(page, 'Clear with Solid panels off');

  // it follows the person to Lantern, the other theme that shows glass solid
  await page.click('#settings [data-seg="theme"] [data-v="dark"]');
  await page.click('#themeDark [data-v="lantern"]');
  assert.strictEqual(await section.isVisible(), true, 'Lantern has the section too');
  assert.strictEqual(await row.locator('input').isChecked(), false, 'with the row still off');
  await glass(page, 'Lantern with Solid panels off');

  // Default is raised, so it draws no glass, offers nothing here, and is not changed by the setting being off
  await page.click('#themeDark [data-v="default"]');
  assert.strictEqual(await section.isVisible(), false, 'Default dark has no Accessibility section');
  await solid(page, 'Default dark');
  await page.click('#settings [data-seg="theme"] [data-v="light"]');
  await page.click('#themeLight [data-v="default"]');
  assert.strictEqual(await section.isVisible(), false, 'Default light has none either');
  await solid(page, 'Default light');

  // on again, Clear is solid
  await page.click('#themeLight [data-v="clear"]');
  assert.strictEqual(await section.isVisible(), true, 'Clear shows the section again');
  await row.click();
  assert.strictEqual(await row.locator('input').isChecked(), true, 'clicking the row turns it on');
  assert.strictEqual(await saved(), true, 'and that is kept');
  await solid(page, 'Clear with Solid panels on');

  // the system's own wish for more contrast shows the glass solid whatever Solid panels says
  await row.click();
  await glass(page, 'Clear with Solid panels off, before the system asks');
  await page.emulateMedia({ contrast: 'more' });
  await solid(page, 'Clear with Solid panels off and more contrast asked for');
  await page.click('#themeLight [data-v="default"]');
  await solid(page, 'Default light with more contrast asked for');
  await page.emulateMedia({ contrast: 'no-preference' });
  await page.click('#themeLight [data-v="clear"]');
  await glass(page, 'Clear with Solid panels off once the system stops asking');

  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
console.log('solidPanels ok');
