// Alt+S switches the card style from the keyboard: Flat, Raised, Splash and back to Flat. It changes the setting the Card style row in
// Settings shows, so the row follows and the choice is kept; it says what the cards are now; it does nothing while typing, in quick
// capture or with another modifier held; and in Clear and Lantern, which have no Card style, it changes nothing and says so. Settings
// shows the key twice, in the Board tab's list and beside the Card style row, both as the keymap spells it for this computer.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { SHORTCUTS } from '../src/web/input/keymap.ts';
import { open } from './support/cardLook.ts';
import { checks } from './support/checks.ts';
import { still } from './support/settled.ts';

const ENTRY = SHORTCUTS.find(s => s.id === 'cardStyle');
assert.ok(ENTRY, 'the keymap has a card style entry');
assert.strictEqual(ENTRY.keys, '⌥S', 'it is Option+S');
assert.strictEqual(ENTRY.group, 'app', 'in Panels and views');
// what Settings shows for it here: Mac symbols on a Mac, spelt out elsewhere (platform/osWords.ts)
const SHOWN = process.platform === 'darwin' ? '⌥S' : 'Alt+S';

const styleOf = (page: Page) =>
  page.evaluate(() => [...document.body.classList].filter(c => c.startsWith('cards-')).join(' ') || 'flat');
const saved = async (page: Page) =>
  (await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'))).cardStyle;
const said = (page: Page) => page.evaluate(() => window.__fenmyr.said().map(s => s.text));
const chosen = (page: Page) => page.locator('#settings [data-seg="cardStyle"] button.on').allInnerTexts();
const openAppearance = async (page: Page) => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  await still(page);
};

const c = checks();

await c.check('Alt+S goes Raised, Splash, Flat, the row follows, and each press says the style', async () => {
  const l = await open({ theme: 'light' });
  try {
    const { page } = l;
    assert.strictEqual(await styleOf(page), 'flat', 'Flat is where it starts');
    await openAppearance(page);
    assert.deepStrictEqual(await chosen(page), ['Flat'], 'and the row says Flat');
    for (const [style, button, line] of [
      ['cards-raised', 'Raised', 'Cards: Raised'],
      ['cards-splash', 'Splash', 'Cards: Splash'],
      ['flat', 'Flat', 'Cards: Flat'],
    ] as const) {
      await page.keyboard.press('Alt+s');
      await still(page);
      assert.strictEqual(await styleOf(page), style, `${line}: <body> says ${style}`);
      assert.deepStrictEqual(await chosen(page), [button], `${line}: the Card style row follows`);
      assert.strictEqual(await saved(page), style.replace('cards-', ''), `${line}: the choice is saved`);
      const lines = await said(page);
      assert.strictEqual(lines.at(-1), line, `${line}: it says so`);
    }
    assert.deepStrictEqual(await said(page), ['Cards: Raised', 'Cards: Splash', 'Cards: Flat'], 'one line a press');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('the choice survives a restart', async () => {
  const first = await open({ theme: 'light' });
  let kept: Record<string, unknown>;
  try {
    await first.page.keyboard.press('Alt+s');
    await first.page.keyboard.press('Alt+s');
    await still(first.page);
    assert.strictEqual(await styleOf(first.page), 'cards-splash', 'two presses make it Splash');
    kept = await first.page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'));
    assert.strictEqual(kept.cardStyle, 'splash', 'and Splash is what was saved');
  } finally {
    await first.close();
  }
  // the launcher writes the settings it is given at every load, so a start from what the first one saved stands for a reload
  const again = await open(kept);
  try {
    assert.strictEqual(await styleOf(again.page), 'cards-splash', 'Splash is drawn after a start');
    await openAppearance(again.page);
    assert.deepStrictEqual(await chosen(again.page), ['Splash'], 'and chosen in Settings');
    await again.page.keyboard.press('Escape');
    await again.page.keyboard.press('Alt+s');
    await still(again.page);
    assert.strictEqual(await styleOf(again.page), 'flat', 'and the next press goes round to Flat');
  } finally {
    await again.close();
  }
});

await c.check('it does nothing while typing, in quick capture or with another modifier held', async () => {
  const l = await open({ theme: 'light', cardStyle: 'raised' });
  try {
    const { page } = l;
    const nothing = async (why: string) => {
      await still(page);
      assert.strictEqual(await styleOf(page), 'cards-raised', `${why}: the style is as it was`);
      assert.deepStrictEqual(await said(page), [], `${why}: nothing is said`);
    };
    for (const keys of ['Shift+Alt+s', 'Alt+Control+s', 'Alt+Meta+s', 's']) {
      await page.keyboard.press(keys);
      await nothing(keys);
    }
    await page.dblclick('#cards [data-id="n1"]');
    await page.waitForFunction(() => window.__fenmyr.editing);
    await page.keyboard.press('Alt+s');
    await nothing('typing in a note');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.waitForFunction(() => document.getElementById('capture')?.classList.contains('on'));
    await page.keyboard.press('Alt+s');
    await nothing('quick capture');
    await page.keyboard.press('Escape');
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="general"]');
    await page.focus('#settings .set-input');
    await page.keyboard.press('Alt+s');
    await nothing('a field in Settings');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('in Clear and Lantern it changes nothing and says why', async () => {
  for (const [settings, name] of [
    [{ theme: 'light', lightTheme: 'clear', cardStyle: 'splash' }, 'Clear'],
    [{ theme: 'dark', darkTheme: 'lantern' }, 'Lantern'],
  ] as const) {
    const l = await open(settings);
    try {
      const { page } = l;
      const before = await saved(page);
      await page.keyboard.press('Alt+s');
      await still(page);
      assert.strictEqual(await styleOf(page), 'flat', `${name}: cards are drawn Flat`);
      assert.strictEqual(await saved(page), before, `${name}: the choice is not touched`);
      assert.deepStrictEqual(await said(page), ['Card style needs a raised look'], `${name}: it says why`);
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  }
});

await c.check('Settings shows the key in the shortcut list and beside the Card style row', async () => {
  const l = await open({ theme: 'light' });
  try {
    const { page } = l;
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="board"]');
    await still(page);
    const listed = await page.evaluate(() => {
      const group = [...document.querySelectorAll('#setKeys .sk-group')].find(
        g => g.querySelector('.sk-head')?.textContent === 'Panels and views',
      );
      const row = [...(group?.querySelectorAll('.sk-row') ?? [])].find(r =>
        r.textContent?.includes('Switch the card style'),
      );
      return {
        group: !!group,
        does: row?.querySelector('span')?.textContent,
        key: row?.querySelector('kbd.keycap')?.textContent,
      };
    });
    assert.strictEqual(listed.group, true, 'the list has Panels and views');
    assert.strictEqual(listed.does, ENTRY.does, 'the row says what the key does, as the keymap words it');
    assert.strictEqual(listed.key, SHOWN, `and shows ${SHOWN}`);
    await page.click('#setTabs [data-tab="appearance"]');
    await still(page);
    const beside = await page.evaluate(() => {
      const row = document.querySelector('#cardStyleRow'),
        key = row?.querySelector('b kbd.keycap');
      return { name: row?.querySelector('b')?.textContent, key: key?.textContent, shown: !!key?.checkVisibility() };
    });
    assert.strictEqual(beside.key, SHOWN, `the Card style row shows ${SHOWN} beside its name`);
    assert.strictEqual(beside.shown, true, 'and it is visible');
    assert.strictEqual(beside.name, `Card style ${SHOWN}`, 'after the name');
    assert.strictEqual(beside.key, listed.key, 'the same text as the list, which both read from the keymap');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

c.done();
console.log('cardStyleKey ok');
