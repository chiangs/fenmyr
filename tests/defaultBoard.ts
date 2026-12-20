// Default's board is the colour the app starts on (#1041): the window is painted with it before the page has drawn anything, the
// page's own first colour is the same, and the colour picker offers it, with Default's dots and panels, as the first of each list
// and the dark Default's among them, in place of the old putty and brown that Default no longer has.
import assert from 'node:assert';
import { DEFAULT_BOARD } from '../src/shared/defaultBoard.ts';
import { DEFAULT_DARK, DEFAULT_LIGHT } from '../src/web/settings/themeRaised.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const light = DEFAULT_LIGHT.tokens,
  dark = DEFAULT_DARK.tokens;
const c = checks();

c.check('the table and the shared colour agree, and are the new Default board', () => {
  assert.strictEqual(light.bg, DEFAULT_BOARD.light);
  assert.strictEqual(dark.bg, DEFAULT_BOARD.dark);
  assert.deepStrictEqual([DEFAULT_BOARD.light, DEFAULT_BOARD.dark], ['#ece7e1', '#2f2a26']);
});

const l = await launch();
try {
  const { page, app } = l;
  await c.check('the window is painted with the light Default board before the page draws', async () => {
    const painted = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBackgroundColor());
    assert.strictEqual(painted?.toLowerCase(), DEFAULT_BOARD.light);
  });
  await c.check("the page's own first colour is the same", async () => {
    const first = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--html-bg').trim(),
    );
    assert.strictEqual(first, DEFAULT_BOARD.light);
  });

  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  const offered = async (chip: string) => {
    await page.click(`[data-col="${chip}"]`);
    await page.waitForSelector('#cpop.on');
    const hexes = await page.$$eval('#cpQuick button', bs => bs.map(b => b.getAttribute('data-hex')));
    // Escape would close Settings too, which holds the next chip
    await page.evaluate(() => document.getElementById('cpop')?.classList.remove('on'));
    return hexes;
  };
  for (const [chip, key] of [
    ['bg', 'bg'],
    ['dot', 'dot'],
    ['panel', 'panel'],
  ] as const)
    await c.check(`the ${chip} presets begin with Default's and hold the dark Default's`, async () => {
      const got = await offered(chip);
      assert.strictEqual(got[0], light[key], `the first is Default light's ${chip}`);
      assert.ok(got.includes(dark[key]), `Default dark's ${chip} is in the list`);
      for (const old of ['#faf7f2', '#e4dccf', '#1d1a16', '#3a332b', '#28231d'])
        assert.ok(!got.includes(old), `the old ${old} is gone`);
    });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
c.done();
console.log('DEFAULT BOARD OK');
