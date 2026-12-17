// Every theme has a Panels choice in Settings, Appearance, Look: its own surface (Raised for Default, Midsummer, Polar Night and
// Fog, Solid for Clear and Lantern) or Glass, which lets the board show through, blurred. The toolbar is read as it paints: its
// blur layer (::before) has a backdrop filter only while it is glass, its fill layer (::after) is opaque only while it is
// solid, and a raised one has shadows lit from the top left. The choice is one saved setting, and an older Solid panels
// setting that was off loads as Glass.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

// what Default light drew the toolbar with on origin/main, before there was a raised look: its shadow and how much of its own
// fill its glass kept
const MAIN = { boxShadow: 'rgba(150, 95, 35, 0.14) 0px 8px 26px 0px', tint: '62%' };

// what the toolbar draws: its shadows, the blur behind it, how much of its own fill shows, and how much of it the glass keeps
const toolbar = async (page: Page) => {
  await still(page);
  return page.evaluate(() => {
    const tools = document.querySelector('#tools');
    if (!tools) throw new Error('no toolbar');
    const [, , , alpha = 0] = window.__paint(getComputedStyle(tools, '::after').backgroundColor);
    const boxShadow = getComputedStyle(tools).boxShadow;
    // each shadow starts with its colour, whose closing bracket is followed by the two offsets
    const offsets = [...boxShadow.matchAll(/\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px/g)].map(m => [Number(m[1]), Number(m[2])]);
    return {
      boxShadow,
      offsets,
      tint: getComputedStyle(tools).getPropertyValue('--vitre-tint'),
      blur: getComputedStyle(tools, '::before').backdropFilter,
      alpha,
    };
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

const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings });
  await installPaint(l.page);
  return l;
};
const group = (page: Page) => page.locator('#settings [data-seg="panels"]');
const showRow = async (page: Page) => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
};
const words = (page: Page) => group(page).locator('button').allInnerTexts();
const chosen = (page: Page) => group(page).locator('button.on').allInnerTexts();
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'));
const pick = (page: Page, value: string) => page.click(`#settings [data-seg="panels"] [data-v="${value}"]`);

const c = checks();

await c.check('Default light offers Raised and Glass, with Raised chosen, and draws the toolbar raised', async () => {
  const l = await open({ theme: 'light', lightTheme: 'default' });
  try {
    const { page } = l;
    await showRow(page);
    assert.strictEqual(await group(page).isVisible(), true, 'the Panels row shows on Appearance');
    assert.strictEqual(
      await page.locator('#settings .set-row:has(#panelsSeg) b').innerText(),
      'Panels',
      'named Panels',
    );
    assert.deepStrictEqual(await words(page), ['Raised', 'Glass'], 'with Raised and Glass to choose');
    assert.deepStrictEqual(await chosen(page), ['Raised'], 'Raised is chosen');
    const { offsets, blur } = await toolbar(page);
    assert.strictEqual(offsets.length, 5, 'the toolbar has five shadows: two lights, two shades and a bevel');
    const [[lightX = 0, lightY = 0] = [], , [shadeX = 0, shadeY = 0] = []] = offsets;
    assert.ok(lightX < 0 && lightY < 0, `the first falls from the top left (${lightX} ${lightY})`);
    assert.ok(shadeX > 0 && shadeY > 0, `and the third to the bottom right (${shadeX} ${shadeY})`);
    assert.strictEqual(blur, 'none', 'nothing is blurred behind it');
    assert.strictEqual((await saved(page)).glassPanels, false, 'and the setting is off');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('Glass gives Default light the toolbar it had before it was raised, and it is kept', async () => {
  const l = await open({ theme: 'light', lightTheme: 'default' });
  try {
    const { page } = l;
    await showRow(page);
    await pick(page, 'glass');
    assert.deepStrictEqual(await chosen(page), ['Glass'], 'Glass is chosen');
    const { boxShadow, tint } = await toolbar(page);
    assert.strictEqual(boxShadow, MAIN.boxShadow, 'the toolbar has the shadow it had');
    assert.strictEqual(tint, MAIN.tint, 'and its glass keeps the share of its fill that it kept');
    await glass(page, 'Default light with Glass');
    assert.strictEqual((await saved(page)).glassPanels, true, 'the choice is kept');

    await pick(page, 'own');
    assert.deepStrictEqual(await chosen(page), ['Raised'], 'Raised brings it back');
    assert.strictEqual((await toolbar(page)).offsets.length, 5, 'and its five shadows with it');
    assert.strictEqual((await saved(page)).glassPanels, false, 'and that is kept');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('what Glass saved loads back as Glass', async () => {
  const first = await open({ theme: 'light', lightTheme: 'default' });
  let kept: Record<string, unknown>;
  try {
    await showRow(first.page);
    await pick(first.page, 'glass');
    kept = await saved(first.page);
  } finally {
    await first.close();
  }
  // the launcher writes the settings it is given at every load, so a second start from what the first one saved stands for a reload
  const l = await open(kept);
  try {
    const { page } = l;
    await showRow(page);
    assert.deepStrictEqual(await chosen(page), ['Glass'], 'Glass is still chosen');
    await glass(page, 'Default light after a start with Glass saved');
  } finally {
    await l.close();
  }
});

await c.check('Clear offers Solid and Glass, with Solid chosen, and Glass turns its glass on', async () => {
  const l = await open({ theme: 'light', lightTheme: 'clear' });
  try {
    const { page } = l;
    await solid(page, 'Clear to begin with');
    await showRow(page);
    assert.deepStrictEqual(await words(page), ['Solid', 'Glass'], 'Solid and Glass to choose');
    assert.deepStrictEqual(await chosen(page), ['Solid'], 'Solid is chosen');
    assert.strictEqual(
      await page.locator('#settings #setAccess').isVisible(),
      true,
      'Clear has an Accessibility section',
    );
    assert.strictEqual(
      await page.locator('#settings #setAccess', { hasText: 'Solid panels' }).count(),
      0,
      'with no Solid panels row left in it',
    );

    await pick(page, 'glass');
    assert.strictEqual((await saved(page)).glassPanels, true, 'the choice is kept');
    await glass(page, 'Clear with Glass');

    // the system's own wish for more contrast shows the glass solid whatever the choice says
    await page.emulateMedia({ contrast: 'more' });
    await solid(page, 'Clear with Glass and more contrast asked for');
    await page.emulateMedia({ contrast: 'no-preference' });
    await glass(page, 'Clear with Glass once the system stops asking');

    await pick(page, 'own');
    await solid(page, 'Clear with Solid chosen again');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check(
  'the first word follows the theme in use, and the choice goes with the person to the next theme',
  async () => {
    const l = await open({ theme: 'light', lightTheme: 'default' });
    try {
      const { page } = l;
      await showRow(page);
      assert.deepStrictEqual(await words(page), ['Raised', 'Glass'], 'Default says Raised');
      await pick(page, 'glass');
      await page.click('#themeLight [data-v="clear"]');
      assert.deepStrictEqual(await words(page), ['Solid', 'Glass'], 'Clear says Solid');
      assert.deepStrictEqual(await chosen(page), ['Glass'], 'with Glass still chosen');
      await glass(page, 'Clear with Glass chosen in Default');
      await page.click('#settings [data-seg="theme"] [data-v="dark"]');
      await page.click('#themeDark [data-v="polar-night"]');
      assert.deepStrictEqual(await words(page), ['Raised', 'Glass'], 'Polar Night says Raised');
      await glass(page, 'Polar Night with Glass');
      await page.click('#themeDark [data-v="lantern"]');
      assert.deepStrictEqual(await words(page), ['Solid', 'Glass'], 'Lantern says Solid');
      await glass(page, 'Lantern with Glass');
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  },
);

await c.check(
  'a saved Solid panels setting that was off loads as Glass, and the new setting wins over it',
  async () => {
    for (const { saved: settings, wants, why } of [
      { saved: { solidPanels: false }, wants: 'Glass', why: 'Solid panels off' },
      { saved: { solidPanels: true }, wants: 'Solid', why: 'Solid panels on' },
      { saved: {}, wants: 'Solid', why: 'nothing saved' },
      {
        saved: { solidPanels: false, glassPanels: false },
        wants: 'Solid',
        why: 'Glass saved off beside Solid panels off',
      },
    ]) {
      const l = await open({ theme: 'light', lightTheme: 'clear', ...settings });
      try {
        const { page } = l;
        await showRow(page);
        assert.deepStrictEqual(await chosen(page), [wants], `Clear with ${why} shows ${wants}`);
        if (wants === 'Glass') await glass(page, `Clear with ${why}`);
        else await solid(page, `Clear with ${why}`);
      } finally {
        await l.close();
      }
    }
  },
);

c.done();
console.log('panelsChoice ok');
