// Settings, Appearance, Cards and grid, Splash corner: which corner of a card its colour sits in. The row is there only while Splash
// is chosen, and not in Clear or Lantern, which have no Card style. Choosing moves the splash at once and is kept for the next
// start, and a value it does not know is Top right.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { type Look, look, named, open, same, splashed } from './support/cardLook.ts';
import { checks } from './support/checks.ts';
import { still } from './support/settled.ts';

const openTab = async (page: Page) => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
};
const shown = (page: Page) => page.locator('#settings #splashCornerRow').isVisible();
const chosen = (page: Page) => page.locator('#settings [data-seg="splashCorner"] button.on').allInnerTexts();
const atBottom = (page: Page) => page.evaluate(() => document.body.classList.contains('splash-bottom'));
const saved = (page: Page): Promise<Record<string, unknown>> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'));

// where the splash's box is in its card, from the edge it should sit on
const cornerOf = ({ splash }: Look) => {
  assert.ok(splash, 'the card has a splash');
  const { top, h, cardH } = splash.box;
  if (Math.abs(top) <= 0.5) return 'top';
  return Math.abs(top + h - cardH) <= 0.5 ? 'bottom' : `${top} px down`;
};
// the room a note's words keep on the right, and the float beside its first lines
const roomOf = (page: Page) =>
  page.evaluate(() => {
    const card = document.querySelector('#cards [data-id="n1"]'),
      content = card?.querySelector(':scope > .card-content'),
      title = card?.querySelector('.note-title'),
      body = card?.querySelector('.note-body'),
      due = card?.querySelector('.due-row > .due');
    if (!content || !title || !body || !due) throw new Error('no note');
    return {
      right: getComputedStyle(content).paddingRight,
      title: getComputedStyle(title).paddingRight,
      float: getComputedStyle(body, '::before').float,
      due: window.__paint(getComputedStyle(due).backgroundColor),
    };
  });

const c = checks();

await c.check('the row shows only while Splash is chosen, with Top right chosen to begin with', async () => {
  const l = await open({ theme: 'light' });
  try {
    const { page } = l;
    await openTab(page);
    assert.strictEqual(await shown(page), false, 'Flat has no corner to choose');
    await page.click('#settings [data-seg="cardStyle"] [data-v="raised"]');
    assert.strictEqual(await shown(page), false, 'nor has Raised');
    await page.click('#settings [data-seg="cardStyle"] [data-v="splash"]');
    assert.strictEqual(await shown(page), true, 'Splash has');
    const row = page.locator('#settings #splashCornerRow');
    assert.strictEqual(await row.locator('b').innerText(), 'Splash corner', 'its name');
    assert.strictEqual(await row.locator('small').innerText(), "Where a card's colour sits", 'and what it is for');
    assert.deepStrictEqual(await row.locator('button').allInnerTexts(), ['Top right', 'Bottom right'], 'its options');
    assert.deepStrictEqual(await chosen(page), ['Top right'], 'Top right is chosen');
    assert.strictEqual(await row.evaluate(r => r.previousElementSibling?.id), 'cardStyleRow', 'it is under Card style');
    await page.click('#settings [data-seg="cardStyle"] [data-v="flat"]');
    assert.strictEqual(await shown(page), false, 'and it goes when another style is chosen');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('Clear and Lantern have no row and no splash, and the choice waits for the other themes', async () => {
  for (const [theme, key, name] of [
    ['light', 'lightTheme', 'clear'],
    ['dark', 'darkTheme', 'lantern'],
  ] as const) {
    const l = await open({ theme, [key]: name, cardStyle: 'splash', splashCorner: 'bottom' });
    try {
      const { page } = l;
      await openTab(page);
      assert.strictEqual(await shown(page), false, `${name}: no row`);
      assert.strictEqual(await atBottom(page), false, `${name}: nothing on <body> asks for a corner`);
      await page.click(`#theme${theme === 'light' ? 'Light' : 'Dark'} [data-v="default"]`);
      assert.strictEqual(await shown(page), true, 'Default has the row');
      assert.deepStrictEqual(await chosen(page), ['Bottom right'], 'with the choice kept');
      assert.strictEqual(await atBottom(page), true, 'and drawn');
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  }
});

let kept: Record<string, unknown> = {};
await c.check('choosing moves the splash at once, with the room for the words, and is saved', async () => {
  const l = await open({ theme: 'light', cardStyle: 'splash' });
  try {
    const { page } = l,
      cards = [
        ['n1', '--card-butter'],
        ['l1', '--card-mint'],
        ['k1', '--card-pink'],
      ] as const,
      corners = async () => {
        const at: string[] = [];
        for (const [id, colour] of cards) at.push(cornerOf(await look(page, id, colour)));
        return at;
      };
    assert.deepStrictEqual(await corners(), ['top', 'top', 'top'], 'it starts at the top');
    const above = await roomOf(page);
    assert.deepStrictEqual(
      [above.right, above.title, above.float],
      ['28px', '28px', 'right'],
      'its first lines give way',
    );

    await openTab(page);
    await page.click('#settings [data-seg="splashCorner"] [data-v="bottom"]');
    await still(page);
    assert.deepStrictEqual(await corners(), ['bottom', 'bottom', 'bottom'], 'Bottom right moves it at once');
    const below = await roomOf(page);
    assert.deepStrictEqual(
      [below.right, below.title, below.float],
      ['49px', '0px', 'none'],
      'and every line gives way',
    );
    const note = await look(page, 'n1', '--card-butter');
    same(below.due, note.panel, 'its Due is filled with the panel, over the splash');
    assert.strictEqual(below.due[3], 1, 'and lets none of it through');
    // a doc's is as tall as the doc in either corner
    const doc = await look(page, 'd1', '--snow');
    splashed(doc, await named(page, '--splash-white'), 'a doc', { w: 82, h: Number.POSITIVE_INFINITY, tall: 1 });
    kept = await saved(page);
    assert.strictEqual(kept.splashCorner, 'bottom', 'the choice is saved');

    await page.click('#settings [data-seg="splashCorner"] [data-v="top"]');
    await still(page);
    assert.deepStrictEqual(await corners(), ['top', 'top', 'top'], 'and Top right moves it back');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('a start from what was saved draws it, and an unknown value is Top right', async () => {
  // the launcher writes the settings it is given at every load, so a second start from what the first one saved stands for a reload
  const again = await open(kept);
  try {
    assert.strictEqual(cornerOf(await look(again.page, 'n1', '--card-butter')), 'bottom', 'it is where it was left');
    await openTab(again.page);
    assert.deepStrictEqual(await chosen(again.page), ['Bottom right'], 'and chosen in Settings');
  } finally {
    await again.close();
  }
  const odd = await open({ theme: 'light', cardStyle: 'splash', splashCorner: 'middle' });
  try {
    assert.strictEqual(cornerOf(await look(odd.page, 'n1', '--card-butter')), 'top', 'an unknown value is Top right');
    await openTab(odd.page);
    assert.deepStrictEqual(await chosen(odd.page), ['Top right'], 'and chosen in Settings');
  } finally {
    await odd.close();
  }
});

c.done();
console.log('splashCorner ok');
