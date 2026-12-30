// The theme tiles in Settings and in setup: the seven of a mode sit in one row, a narrow window wraps them with none cut off,
// no name breaks inside a word even when it is the chosen, bolder one, setup's step doesn't scroll, and a picture shows its
// theme whatever else is chosen.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const c = checks(),
  note = { id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 100, r: 0, text: 'x', color: 'butter' },
  boards = [{ id: 'b', name: 'B', cards: [note], links: [], tray: [] }];

/** For each group: how many tiles, in how many lines, the tiles that stick out of it, and the names that break in a word. */
const groups = (page: Page, picker: string) =>
  page.evaluate(id => {
    const lineTops = (el: Element) => new Set([...el.getClientRects()].map(r => Math.round(r.top)));
    return [...document.querySelectorAll(`${id} [role="radiogroup"]`)].map(group => {
      const tiles = [...group.querySelectorAll('.tp-row')],
        box = group.getBoundingClientRect(),
        broken = tiles.flatMap(tile => {
          const was = tile.getAttribute('aria-checked') ?? 'false',
            words = tile.querySelector('.tp-name')?.firstChild;
          if (!(words instanceof Text)) return ['a tile with no name'];
          tile.setAttribute('aria-checked', 'true');
          const edge = tile.getBoundingClientRect(),
            bad = [...words.data.matchAll(/\S+/g)].filter(m => {
              const word = document.createRange();
              word.setStart(words, m.index);
              word.setEnd(words, m.index + m[0].length);
              const at = word.getBoundingClientRect(),
                lines = new Set([...word.getClientRects()].map(r => Math.round(r.top))).size;
              return lines !== 1 || at.left < edge.left || at.right > edge.right;
            });
          tile.setAttribute('aria-checked', was);
          return bad.map(m => m[0]);
        });
      return {
        tiles: tiles.length,
        lines: new Set(tiles.flatMap(t => [...lineTops(t)])).size,
        out: tiles.filter(t => {
          const r = t.getBoundingClientRect();
          return r.left < box.left || r.right > box.right || r.bottom > box.bottom;
        }).length,
        broken,
      };
    });
  }, picker);

const openAppearance = async (page: Page) => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  await still(page);
};
const whole = { tiles: 7, lines: 1, out: 0, broken: [] };

for (const [name, settings] of [
  ['Fog', { theme: 'light', lightTheme: 'fog' }],
  ['Lantern', { theme: 'dark', darkTheme: 'lantern' }],
  ['Glass', { theme: 'light', glassPanels: true }],
] as const) {
  const l = await launch({ boards, open: 'b', settings });
  await l.page.setViewportSize({ width: 1440, height: 960 });
  await openAppearance(l.page);
  await c.check(`${name}: seven tiles in one row for light and one for dark, every name whole`, async () => {
    assert.deepStrictEqual(await groups(l.page, '#themePick'), [whole, whole]);
  });
  await l.page.setViewportSize({ width: 480, height: 800 });
  await still(l.page);
  await c.check(`${name}: a narrow window wraps the tiles and cuts none off`, async () => {
    const two = { ...whole, lines: 2 };
    assert.deepStrictEqual(await groups(l.page, '#themePick'), [two, two]);
  });
  await l.close();
}

{
  const l = await launch({ boards, open: 'b', settings: { theme: 'light', lightTheme: 'fog' } }),
    { page } = l;
  await openAppearance(page);
  // what each part of every picture is drawn with
  const drawn = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#themePick .lp, #themePick .lp i')].map(el => {
        const css = getComputedStyle(el);
        return [css.backgroundColor, css.backgroundImage, css.boxShadow].join(' ');
      }),
    );
  const before = await drawn();
  await c.check('there is a picture in every tile', () => {
    assert.strictEqual(before.length, 14 * 5, 'a board, a panel and three cards in each of the fourteen');
  });
  for (const [what, press] of [
    ['Card style', '#cardStyleSeg [data-v="splash"]'],
    ['Splash corner', '#splashCornerSeg [data-v="bottom"]'],
    ['Grid shape', '[data-gshape="none"]'],
    ['Matte finish', '#settings [data-set="matte"]'],
    ['Panels', '#panelsSeg [data-v="glass"]'],
    ['the theme in use', '#themeLight [data-v="pool"]'],
  ] as const) {
    await page.click(press);
    await still(page);
    await c.check(`${what} changes no picture`, async () => {
      assert.deepStrictEqual(await drawn(), before);
    });
  }
  await c.check('a dark theme can be chosen in light mode, which stays light', async () => {
    await page.click('#themeDark [data-v="moss"]');
    await still(page);
    const now = await page.evaluate(() => ({
      dark: document.body.classList.contains('dark'),
      chosen: document.querySelector('#themeDark [aria-checked="true"]')?.getAttribute('data-v'),
    }));
    assert.deepStrictEqual(now, { dark: false, chosen: 'moss' });
  });
  await l.close();
}

{
  const own = { light: { bg: '#112233', panel: '#223344', accent: '#445566' }, dark: {} },
    l = await launch({ boards, open: 'b', settings: { theme: 'light', lightTheme: 'fog', colors: own } }),
    { page } = l;
  await openAppearance(page);
  await c.check("a person's own colours are not in the pictures", async () => {
    const board = await page.evaluate(() => {
      const fog = document.querySelector('#themeLight [data-v="fog"] .lp');
      return fog ? getComputedStyle(fog).backgroundColor : '';
    });
    assert.strictEqual(board, 'rgb(232, 234, 236)', "Fog's own board");
  });
  await l.app.context().addInitScript(() => localStorage.removeItem('fenmyr:onboarded'));
  await page.reload();
  await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
  await page.click('#obNext');
  await page.waitForFunction(() => document.querySelector('.ob-step.on[data-step="1"]'));
  for (const [width, height] of [
    [900, 520],
    [600, 700],
  ] as const) {
    await page.setViewportSize({ width, height });
    await still(page);
    await c.check(`setup at ${width} × ${height}: four tiles in a row, every name whole, and no scroll`, async () => {
      const four = { ...whole, tiles: 4 };
      assert.deepStrictEqual(await groups(page, '#obThemes'), [four, four]);
      const more = await page.evaluate(() => {
        const panel = document.querySelector('#onboard .ob-panel');
        return panel ? panel.scrollHeight - panel.clientHeight : Number.NaN;
      });
      assert.ok(more <= 0, `${more} px more than its panel`);
    });
  }
  await l.close();
}
c.done();
