// The routes only some buttons with a popup have, beside the ones tests/openButtons.ts tries on them all: ··· standing in for
// a tool tucked in it, a menu opened with nothing focused, the Customise menu, Escape over a rail widget, the phone's sheet,
// and a second press on ··· and Zoom closing their menus.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Launched, launch } from './support/launch.ts';
import { attr, away, board, key, menuOpen, paint, press, putDown, stubDevices } from './support/openers.ts';
import { still } from './support/settled.ts';

const c = checks();

// ··· stands in for a tool tucked in it. A window that is short folds a column of tools into it.
const short = async (l: Launched, height: number) => {
  await l.app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows()[0]?.setSize(1440, h), height);
  await l.page.waitForFunction(h => innerHeight === h, height);
  await still(l.page);
};
const MORE = '#tbMore';
const tucked = (page: Page, tool: string) =>
  page.$eval(`#tools > [data-add="${tool}"]`, el => el.classList.contains('tb-over'));
// a tucked tool's row in ···'s menu
const item = (name: string) => `#rowMenu [role^="menuitem"]:has-text("${name}")`;

const own = async (name: string, run: (l: Launched) => Promise<void>, settings: object = {}) =>
  c.check(name, async () => {
    const l = await launch({
      boards: [board],
      open: 'b',
      settings: { keys: false, theme: 'light', lightTheme: 'fog', ...settings },
    });
    try {
      await still(l.page);
      await stubDevices(l.page);
      await run(l);
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  });
const FOLDED = { railL: true, railR: true };

await own(
  'in a short window ··· is pressed while Containers is open from it, and flat after',
  async l => {
    const { page } = l;
    await short(l, 700);
    const hand = await paint(page, '#tools > [data-add="pointer"]');
    assert.ok(await tucked(page, 'coll'), 'Containers is tucked in ···');
    await press(page, MORE);
    await page.click(item('Containers'));
    await away(page);
    await still(page);
    assert.ok(await page.$eval('#collPick', el => el.classList.contains('on')), 'its picker shows');
    assert.strictEqual(await attr(page, MORE, 'aria-expanded'), 'true', '··· says it is expanded');
    assert.strictEqual((await paint(page, MORE)).fill, hand.fill, 'and is drawn as the tool in hand is');
    await key(page, 'Escape');
    assert.strictEqual(await attr(page, MORE, 'aria-expanded'), 'false', 'it says not after Escape');
    assert.notStrictEqual((await paint(page, MORE)).fill, hand.fill, 'and is flat');
  },
  FOLDED,
);

await own(
  '··· still ticks Shapes while its picker is open from there',
  async l => {
    const { page } = l;
    await short(l, 700);
    assert.ok(await tucked(page, 'shape'), 'Shapes is tucked in ···');
    await press(page, MORE);
    await page.click(item('Shapes'));
    await away(page);
    await still(page);
    assert.ok(await page.$eval('#shapePick', el => el.classList.contains('on')), 'its picker shows');
    await press(page, MORE);
    assert.strictEqual(
      await page.$eval(item('Shapes'), el => el.getAttribute('aria-checked')),
      'true',
      'Shapes is ticked in the menu',
    );
  },
  FOLDED,
);

await own(
  '··· clicked from script with nothing focused is pressed',
  async ({ page }) => {
    const hand = await paint(page, '#tools > [data-add="pointer"]');
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      document.getElementById('tbMore')?.click();
      // a script's click sends the frame loop that draws ··· (syncMore) no pointer or key to wake it, so this does
      window.dispatchEvent(new Event('resize'));
    });
    await still(page);
    assert.ok(await menuOpen(page), 'its menu shows');
    assert.strictEqual(await attr(page, MORE, 'aria-expanded'), 'true', '··· says it is expanded');
    assert.strictEqual((await paint(page, MORE)).fill, hand.fill, 'and is drawn as the tool in hand is');
  },
  FOLDED,
);

await own('a right-click on Shapes leaves it flat while the Customise menu shows', async ({ page }) => {
  const hand = await paint(page, '#tools > [data-add="pointer"]');
  await page.click('#tools > [data-add="shape"]', { button: 'right' });
  await away(page);
  await still(page);
  assert.ok(await page.$eval('#rowMenu', el => el.textContent?.includes('Customise toolbar')), 'the menu shows');
  assert.strictEqual(
    await attr(page, '#tools > [data-add="shape"]', 'aria-expanded'),
    'false',
    'Shapes is not expanded',
  );
  assert.notStrictEqual((await paint(page, '#tools > [data-add="shape"]')).fill, hand.fill, 'and is flat');
});

await own(
  'Escape closes a rail widget with every picker closed',
  async ({ page }) => {
    await page.click('.rail [data-rail="layers"]');
    await still(page);
    assert.strictEqual(await attr(page, '.rail [data-rail="layers"]', 'aria-expanded'), 'true', 'Layers is open');
    await key(page, 'Escape');
    assert.strictEqual(await attr(page, '.rail [data-rail="layers"]', 'aria-expanded'), 'false', 'Escape closes it');
  },
  FOLDED,
);

await own(
  'Escape closes a picker before the rail widget under it',
  async ({ page }) => {
    const layers = '.rail [data-rail="layers"]';
    await press(page, layers);
    // by keyboard, since a press would close Layers, and Containers, since Templates takes the focus into a field of its own
    await page.focus('#tools > [data-add="coll"]');
    await key(page, 'Enter');
    assert.ok(await page.$eval('#collPick', el => el.classList.contains('on')), 'Containers opens');
    assert.strictEqual(await attr(page, layers, 'aria-expanded'), 'true', 'over Layers');
    await key(page, 'Escape');
    assert.ok(!(await page.$eval('#collPick', el => el.classList.contains('on'))), 'Escape closes Containers');
    assert.strictEqual(await attr(page, layers, 'aria-expanded'), 'true', 'and leaves Layers');
    await key(page, 'Escape');
    assert.strictEqual(await attr(page, layers, 'aria-expanded'), 'false', 'the next one closes Layers');
  },
  FOLDED,
);

await own(
  'Escape and a press in the Pieces panel leave a rail widget open, as they did',
  async ({ page }) => {
    await page.click('.rail [data-rail="layers"]');
    await still(page);
    // selecting a screen opens its Pieces panel beside it, which is no press, so the widget stays open to see what the
    // panel does to it
    await page.evaluate(() => window.__fenmyr.selectOnly(['s']));
    await page.waitForFunction(() => !document.getElementById('piecePick')?.hidden);
    await still(page);
    const layers = () => attr(page, '.rail [data-rail="layers"]', 'aria-expanded');
    assert.strictEqual(await layers(), 'true', 'with Layers open beside it');
    await page.click('#piecePick', { position: { x: 146, y: 4 } });
    await still(page);
    assert.strictEqual(await layers(), 'true', 'a press in the panel leaves Layers open');
    await key(page, 'Escape');
    assert.ok(await page.evaluate(() => document.getElementById('piecePick')?.hidden), 'Escape closes the panel');
    assert.strictEqual(await layers(), 'true', 'and leaves Layers open');
    await key(page, 'Escape');
    assert.strictEqual(await layers(), 'false', 'the next one closes Layers');
  },
  FOLDED,
);

// a second press on a button that opens a menu closes it, and a third opens it again
const MENU_BUTTONS: [string, string, object][] = [
  ['···', MORE, FOLDED],
  ['the rail’s Zoom', '#railZoom', FOLDED],
  ['the zoom widget’s own button', '#zoom', {}],
];
for (const [name, sel, settings] of MENU_BUTTONS)
  await own(
    `a second press on ${name} closes its menu, and a third opens it`,
    async ({ page }) => {
      const menus = () => page.$$eval('#rowMenu', ms => ms.length);
      await press(page, sel);
      assert.strictEqual(await menus(), 1, 'the first press opens its menu');
      await press(page, sel);
      assert.strictEqual(await menus(), 0, 'the second closes it');
      await press(page, sel);
      assert.strictEqual(await menus(), 1, 'the third opens it again');
    },
    settings,
  );

await own('Shapes and Containers say they are open on a phone too, and put its sheet away', async ({ page, app }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(390, 844));
  await page.waitForFunction(() => document.body.classList.contains('phone'));
  for (const [tool, picker] of [
    ['shape', '#shapePick'],
    ['coll', '#collPick'],
  ] as const) {
    await still(page);
    await page.click('[data-sheet="add"]');
    await page.click('#shTabs [data-t="0"]');
    await page.click(`#shBody [data-add="${tool}"]`);
    await still(page);
    assert.ok(await page.$eval(picker, el => el.classList.contains('on')), `${picker} shows`);
    assert.strictEqual(await attr(page, `[data-add="${tool}"]`, 'aria-expanded'), 'true', `${tool} says so`);
    await page.waitForFunction(() => !document.getElementById('sheet')?.classList.contains('on'));
    await putDown(page);
  }
});

c.done();
console.log('openButtonRoutes: ok');
