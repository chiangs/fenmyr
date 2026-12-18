// Alt+D switches the theme from the keyboard: Light, Dark and back to Light, with Follow Caelestia between Dark and Light on a
// computer that has a scheme to follow. It presses the Theme row and the Follow Caelestia switch in Settings, so both follow and
// the choice is saved; it says which it landed on; from Match my system the first press goes to the mode that isn't showing; it
// works in every theme and at Home; and it does nothing while typing, in quick capture, in setup or with another modifier held. Settings
// shows the key twice, in the Board tab's list and beside the Theme row, both as the keymap spells it for this computer.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { SHORTCUTS } from '../src/web/input/keymap.ts';
import { cardBoard } from './support/cardLook.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const ENTRY = SHORTCUTS.find(s => s.id === 'theme');
assert.ok(ENTRY, 'the keymap has a theme entry');
assert.strictEqual(ENTRY.keys, '⌥D', 'it is Option+D');
assert.strictEqual(ENTRY.group, 'app', 'in Panels and views');
// what Settings shows for it here: Mac symbols on a Mac, spelt out elsewhere (platform/osWords.ts)
const SHOWN = process.platform === 'darwin' ? '⌥D' : 'Alt+D';

const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-theme-key-'));
// every launch reads its own Caelestia folder, empty unless a scheme is given, so the computer running the test decides nothing
async function open(settings: Record<string, unknown>, scheme?: string) {
  const dir = fs.mkdtempSync(path.join(state, 'cae-'));
  if (scheme) {
    fs.mkdirSync(path.join(dir, 'caelestia'));
    fs.copyFileSync(
      path.join(import.meta.dirname, 'fixtures/caelestia', `${scheme}.json`),
      path.join(dir, 'caelestia', 'scheme.json'),
    );
  }
  const l = await launch({ boards: [cardBoard], open: 'b', settings, env: { XDG_STATE_HOME: dir } });
  if (scheme) await l.page.waitForFunction(() => document.body.classList.contains('has-caelestia'));
  await l.page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  await still(l.page);
  return l;
}

type Looks = { dark: boolean; following: boolean; accent: string };
const looks = (page: Page) =>
  page.evaluate(
    (): Looks => ({
      dark: document.body.classList.contains('dark'),
      following: document.body.classList.contains('following-caelestia'),
      accent: getComputedStyle(document.body).getPropertyValue('--pink-deep').trim(),
    }),
  );
const savedSettings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'));
const said = (page: Page) => page.evaluate(() => window.__fenmyr.said().map(s => s.text));
const row = (page: Page) => page.locator('#settings [data-seg="theme"] button.on').allInnerTexts();
const switchOn = (page: Page) => page.locator('#settings [data-set="caelestia"]').isChecked();
const openAppearance = async (page: Page) => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  await still(page);
};
const press = async (page: Page, keys = 'Alt+d') => {
  await page.keyboard.press(keys);
  await still(page);
};
// runs one check on a fresh app and always closes it, with the page's errors checked on the way out
async function using(
  settings: Record<string, unknown>,
  scheme: string | undefined,
  run: (page: Page) => Promise<void>,
) {
  const l = await open(settings, scheme);
  try {
    await run(l.page);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

const c = checks();

await c.check('without Caelestia, Alt+D goes Dark, Light, Dark; the Theme row follows and each press says it', () =>
  using({ theme: 'light' }, undefined, async page => {
    assert.strictEqual(
      await page.locator('#settings [data-set="caelestia"]').isVisible(),
      false,
      'no Follow Caelestia',
    );
    await openAppearance(page);
    assert.deepStrictEqual(await row(page), ['Light'], 'the row says Light to begin with');
    for (const [theme, button, dark] of [
      ['dark', 'Dark', true],
      ['light', 'Light', false],
      ['dark', 'Dark', true],
    ] as const) {
      await press(page);
      const line = `Theme: ${button}`;
      assert.strictEqual((await looks(page)).dark, dark, `${line}: the page is drawn ${theme}`);
      assert.deepStrictEqual(await row(page), [button], `${line}: the Theme row follows`);
      assert.strictEqual((await savedSettings(page)).theme, theme, `${line}: the choice is saved`);
      assert.strictEqual((await said(page)).at(-1), line, `${line}: it says so`);
    }
    const lines = ['Theme: Dark', 'Theme: Light', 'Theme: Dark'];
    assert.deepStrictEqual(await said(page), lines, 'one line a press, and never Follow Caelestia');
  }),
);

await c.check('with Caelestia on offer, Alt+D goes Dark, Follow Caelestia, Light, and the next press Dark again', () =>
  using({ theme: 'light' }, 'dark', async page => {
    await openAppearance(page);
    assert.strictEqual(
      await page.locator('#settings [data-set="caelestia"]').isVisible(),
      true,
      'Follow Caelestia is shown',
    );
    assert.strictEqual(await switchOn(page), false, 'and is off');
    const seen: Looks[] = [await looks(page)];
    for (const [line, theme, follow, button] of [
      ['Theme: Dark', 'dark', false, 'Dark'],
      ['Theme: Follow Caelestia', 'dark', true, 'Dark'],
      ['Theme: Light', 'light', false, 'Light'],
      ['Theme: Dark', 'dark', false, 'Dark'],
    ] as const) {
      await press(page);
      const now = await looks(page);
      assert.strictEqual(
        now.following,
        follow,
        `${line}: the page ${follow ? 'follows' : 'does not follow'} Caelestia`,
      );
      assert.strictEqual(await switchOn(page), follow, `${line}: and its switch in Settings says so`);
      assert.deepStrictEqual(await row(page), [button], `${line}: the Theme row is on ${button}`);
      const kept = await savedSettings(page);
      assert.deepStrictEqual([kept.theme, kept.caelestia], [theme, follow], `${line}: the choices are saved`);
      assert.strictEqual((await said(page)).at(-1), line, `${line}: it says so`);
      assert.notStrictEqual(JSON.stringify(now), JSON.stringify(seen.at(-1)), `${line}: it changes what is on screen`);
      seen.push(now);
    }
    assert.strictEqual(seen[2]?.accent, '#bb9af7', 'Follow Caelestia draws the scheme’s accent');
    assert.strictEqual(seen[2]?.dark, true, 'in the scheme’s own mode');
    assert.strictEqual(seen[3]?.dark, false, 'and Light is the light theme again, with no scheme on it');
    const lines = ['Theme: Dark', 'Theme: Follow Caelestia', 'Theme: Light', 'Theme: Dark'];
    assert.deepStrictEqual(await said(page), lines, 'one line a press');
  }),
);

await c.check('a start already following Caelestia goes to Light and turns the switch off', () =>
  using({ theme: 'dark', caelestia: true }, 'dark', async page => {
    await page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
    await openAppearance(page);
    assert.strictEqual(await switchOn(page), true, 'the switch is on');
    await press(page);
    assert.deepStrictEqual((await looks(page)).following, false, 'the page stops following');
    assert.strictEqual(await switchOn(page), false, 'and the switch is off');
    assert.deepStrictEqual(await row(page), ['Light'], 'the row says Light');
    const kept = await savedSettings(page);
    assert.deepStrictEqual([kept.theme, kept.caelestia], ['light', false], 'and both are saved');
    assert.deepStrictEqual(await said(page), ['Theme: Light'], 'it says Light');
  }),
);

await c.check('from Match my system the first press goes to the mode that is not showing', async () => {
  for (const [scheme, shown, to] of [
    ['light', false, 'Dark'],
    ['dark', true, 'Light'],
  ] as const) {
    for (const cae of [undefined, 'dark']) {
      await using({ theme: 'system' }, cae, async page => {
        const name = `${scheme} system${cae ? ' with Caelestia' : ''}`;
        await page.emulateMedia({ colorScheme: scheme });
        await still(page);
        assert.strictEqual((await looks(page)).dark, shown, `${name}: the system's mode is showing`);
        await openAppearance(page);
        assert.deepStrictEqual(await row(page), ['Match my system'], `${name}: the row says so`);
        await press(page);
        assert.deepStrictEqual(await row(page), [to], `${name}: one press goes to ${to}`);
        assert.strictEqual((await looks(page)).dark, !shown, `${name}: and the page changes mode`);
        assert.deepStrictEqual(await said(page), [`Theme: ${to}`], `${name}: it says ${to}, not Follow Caelestia`);
        assert.strictEqual((await savedSettings(page)).theme, to.toLowerCase(), `${name}: and it is saved`);
      });
    }
  }
});

await c.check('it works in Clear and Lantern, and keeps the look it finds', () =>
  using({ theme: 'light', lightTheme: 'clear', darkTheme: 'lantern' }, undefined, async page => {
    await openAppearance(page);
    await press(page);
    assert.strictEqual((await looks(page)).dark, true, 'Clear goes to Dark');
    assert.deepStrictEqual(await row(page), ['Dark'], 'the row follows');
    const lantern = await page.evaluate(() =>
      document.querySelector('#themeDark [aria-checked="true"]')?.textContent?.includes('Lantern'),
    );
    assert.strictEqual(lantern, true, 'on the dark theme chosen, Lantern');
    await press(page);
    assert.strictEqual((await looks(page)).dark, false, 'Lantern goes to Light');
    const kept = await savedSettings(page);
    const looksKept = [kept.theme, kept.lightTheme, kept.darkTheme];
    assert.deepStrictEqual(looksKept, ['light', 'clear', 'lantern'], 'the looks are kept');
    assert.deepStrictEqual(await said(page), ['Theme: Dark', 'Theme: Light'], 'and it says so');
  }),
);

await c.check('it works at Home and Myra says so where she can be seen', () =>
  using({ theme: 'light' }, undefined, async page => {
    await page.evaluate(() => window.__fenmyr.openHome('all'));
    await still(page);
    await press(page);
    assert.strictEqual((await looks(page)).dark, true, 'Home goes dark');
    assert.deepStrictEqual(await said(page), ['Theme: Dark'], 'she says so');
    const seen = await page.evaluate(() => {
      const bubble = document.getElementById('mBubble');
      const box = bubble?.getBoundingClientRect();
      const mid = box ? document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) : null;
      return {
        on: !!bubble?.classList.contains('on'),
        shown: !!bubble?.checkVisibility(),
        top: !!mid && !!bubble?.contains(mid),
      };
    });
    assert.deepStrictEqual(seen, { on: true, shown: true, top: true }, 'and her bubble is on top at Home');
  }),
);

// a press that must change nothing: the page is as it was, nothing is saved and nothing is said
type Was = { dark: boolean; theme: unknown; said: string[] };
const START: Was = { dark: false, theme: 'light', said: [] };
async function untouched(page: Page, why: string, was: Was = START) {
  await still(page);
  assert.strictEqual((await looks(page)).dark, was.dark, `${why}: the theme is as it was`);
  assert.strictEqual((await savedSettings(page)).theme, was.theme, `${why}: nothing is saved`);
  assert.deepStrictEqual(await said(page), was.said, `${why}: nothing is said`);
}
const blur = (page: Page) =>
  page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });

await c.check('it does nothing with another modifier held, or without Alt', () =>
  using({ theme: 'light' }, undefined, async page => {
    for (const keys of ['Shift+Alt+d', 'Alt+Control+d', 'Alt+Meta+d', 'd']) {
      await page.keyboard.press(keys);
      await untouched(page, keys);
    }
  }),
);

await c.check('it does nothing while typing in a note', () =>
  using({ theme: 'light' }, undefined, async page => {
    await page.dblclick('#cards [data-id="n1"]');
    await page.waitForFunction(() => window.__fenmyr.editing);
    await page.keyboard.press('Alt+d');
    await untouched(page, 'typing in a note');
  }),
);

await c.check('it does nothing in quick capture, with the cursor in its field or not', () =>
  using({ theme: 'light' }, undefined, async page => {
    await page.keyboard.press('Control+k');
    await page.waitForFunction(() => document.getElementById('capture')?.classList.contains('on'));
    await page.keyboard.press('Alt+d');
    await untouched(page, 'quick capture, typing');
    await blur(page);
    await page.keyboard.press('Alt+d');
    await untouched(page, 'quick capture, cursor elsewhere');
  }),
);

await c.check('it does nothing in a field or a list of Settings', () =>
  using({ theme: 'light' }, undefined, async page => {
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="general"]');
    await page.focus('#settings .set-input');
    await page.keyboard.press('Alt+d');
    await untouched(page, 'a field in Settings');
    await page.focus('#setBdMonth');
    await page.keyboard.press('Alt+d');
    await untouched(page, 'a list in Settings');
  }),
);

await c.check('it does nothing in setup, which has its own Theme row', async () => {
  const l = await launch({ settings: { tilt: undefined } });
  try {
    const { page } = l;
    // the flag that says setup is done is put back by the launcher, so take it away again before the page loads
    await l.app.context().addInitScript(() => localStorage.removeItem('fenmyr:onboarded'));
    await page.reload();
    await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
    await blur(page);
    const was = { dark: (await looks(page)).dark, theme: (await savedSettings(page)).theme, said: await said(page) };
    await page.keyboard.press('Alt+d');
    await untouched(page, 'setup', was);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('Settings shows the key in the shortcut list and beside the Theme row, and setup does not', () =>
  using({ theme: 'light' }, undefined, async page => {
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="board"]');
    await still(page);
    const listed = await page.evaluate(() => {
      const group = [...document.querySelectorAll('#setKeys .sk-group')].find(
        g => g.querySelector('.sk-head')?.textContent === 'Panels and views',
      );
      const row = [...(group?.querySelectorAll('.sk-row') ?? [])].find(r =>
        r.textContent?.includes('Switch the theme'),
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
      const row = document.querySelector('#settings [data-seg="theme"]')?.closest('.set-row'),
        key = row?.querySelector('b kbd.keycap');
      return { name: row?.querySelector('b')?.textContent, key: key?.textContent, shown: !!key?.checkVisibility() };
    });
    assert.strictEqual(beside.key, SHOWN, `the Theme row shows ${SHOWN} beside its name`);
    assert.strictEqual(beside.shown, true, 'and it is visible');
    assert.strictEqual(beside.name, `Theme ${SHOWN}`, 'after the name');
    assert.strictEqual(beside.key, listed.key, 'the same text as the list, which both read from the keymap');
    // setup's own Theme row is quiet while the key is, so it names no key
    const setup = await page.evaluate(
      () => !!document.querySelector('#onboard [data-seg="theme"]')?.closest('.set-row')?.querySelector('kbd'),
    );
    assert.strictEqual(setup, false, 'setup’s Theme row has no key');
  }),
);

fs.rmSync(state, { recursive: true, force: true });
c.done();
console.log('themeKey ok');
