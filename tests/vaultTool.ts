// The Vault note tool is always in the panel, inactive with its reason in the tooltip until this board can read a vault
// (#460). With no vault, then with a vault no board may read, then once the board's Vault access dialog gives it one:
// the tool is where the table puts it, a click, its key and its hover do nothing while it is inactive, and it is the
// tool it was the moment it can be used. Inactive it is still a row in Settings → Layout → Toolbar, and in ···.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';
import { type Launched, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { quiet as pageQuiet, still } from './support/settled.ts';
import { worded } from './support/worded.ts';

const VNOTE = '#tools [data-add="vnote"]';
const NO_VAULT = 'Vault note: no vault connected';
const NO_ACCESS = 'Vault note: this board has no vault access';
const tool = TOOLBAR.tool('vnote');
if (!tool?.key) throw new Error('the table has no Vault note tool with a key');
// what renderTools builds, before the platform's wording (platform/osWords.ts) reads ⌥N as Alt+N on Linux
const BUILT = `${tool.label} · ${tool.key}`;

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', text: 'A note' };
const board = { id: 'b', name: 'Bare', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

type Seen = { hidden: boolean; inactive: boolean; tip: string; aria: string; lit: boolean; visible: boolean };
const seen = (page: Page) =>
  page.evaluate((selector): Seen => {
    const b = document.querySelector(selector);
    if (!(b instanceof HTMLElement)) throw new Error('no Vault note button in the panel');
    return {
      hidden: b.hasAttribute('hidden'),
      inactive: b.getAttribute('aria-disabled') === 'true',
      tip: b.dataset.tip ?? '',
      aria: b.getAttribute('aria-label') ?? '',
      lit: b.classList.contains('on'),
      visible: b.checkVisibility(),
    };
  }, VNOTE);

// A click on a button Playwright calls disabled (aria-disabled) waits for it to be enabled, so these force it. The click
// still lands on the button's own box.
const press = (page: Page, selector: string) => page.click(selector, { force: true });

// Any answer the picker could give has come by the time a call to the host that was sent after it has: it asks the host
// for the vaults first.
const settled = async (page: Page) => {
  await page.evaluate(() => Fenmyr.vaults());
  await still(page);
};
const picker = (page: Page) => page.locator('#vaultPick').count();
const heard = (page: Page) =>
  page.evaluate(() => ({
    said: document.getElementById('mSay')?.textContent ?? '',
    bubble: document.getElementById('mBubble')?.classList.contains('on') ?? false,
  }));
// what the page's own keydown listener saw of each Alt+N: whether it had already been taken (preventDefault)
const altN = (page: Page) =>
  page.evaluate((): boolean[] => {
    const taken: unknown = Reflect.get(window, 'altN');
    return Array.isArray(taken) ? taken.map(Boolean) : [];
  });
const quiet = async (page: Page, what: string) => {
  const h = await heard(page);
  assert.ok(!h.bubble && h.said === '', `${what}: Myra says nothing about a vault (${JSON.stringify(h.said)})`);
};

// the part of a button that answers the pointer: its fill, its icon's colour, strength and fill layer, its cursor and
// its tooltip
type Answer = { fill: string; ink: string; dim: string; halo: string; cursor: string; tip: string };
const answer = (page: Page, selector: string) =>
  page.evaluate((s): Answer => {
    const b = document.querySelector(s);
    if (!(b instanceof HTMLElement)) throw new Error(`no ${s} on the page`);
    const icon = b.querySelector('.ic'),
      halo = b.querySelector('.ico-h');
    if (!icon || !halo) throw new Error(`${s} has no icon with a fill layer`);
    const paint = (css: string) => window.__paint(css).join(',');
    const layer = document.getElementById('tipLayer');
    const shows = layer?.classList.contains('on') === true && layer.textContent === b.dataset.tip;
    return {
      fill: paint(getComputedStyle(b).backgroundColor),
      ink: paint(getComputedStyle(icon).color),
      dim: getComputedStyle(icon).opacity,
      halo: getComputedStyle(halo).opacity,
      cursor: getComputedStyle(b).cursor,
      tip: shows ? (layer?.textContent ?? '') : 'hidden',
    };
  }, selector);
const hovered = async (page: Page, selector: string) => {
  await page.mouse.move(0, 0);
  await still(page);
  const rest = await answer(page, selector);
  await page.hover(selector, { force: true });
  await pageQuiet(page);
  return { rest, hover: await answer(page, selector) };
};

// The host's folder dialog can't be driven, so a stand-in answers with the sample vault; Connect a vault and everything
// after it is the app's own.
async function connectVault(page: Page, dir: string) {
  await page.evaluate(d => {
    Reflect.set(Fenmyr, 'vaultPick', async () => d);
  }, dir);
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="connections"]');
  await page.click('#vaultAdd');
  await page.waitForSelector('#vaultList .vrow');
  await page.click('#setClose');
  await still(page);
}

// the board's own menu, then the dialog it opens: tick the vault and the whole of it
async function giveAccess(page: Page) {
  await page.mouse.click(900, 280, { button: 'right' });
  await page.click('#rowMenu button:has-text("Vault access for this board…")');
  await page.click('.vdlg .vg-use input');
  await page.click('.vdlg .fc-row input[data-f=""]');
  await page.click('#vaOk');
  await page.waitForSelector('.vdlg', { state: 'detached' });
}

const sampleVault = (l: Launched) => {
  const dir = path.join(l.data, 'vault');
  fs.cpSync(path.join(import.meta.dirname, 'sample-vault'), dir, { recursive: true });
  return dir;
};

const l = await launch({ boards: [board], open: 'b' });
try {
  const { page } = l;
  await installPaint(page);

  // 1. no vault: in the panel where the table puts it, inactive, and a click or its key does nothing
  const ids = await page.$$eval('#tools > [data-add]', bs => bs.map(b => b.getAttribute('data-add')));
  assert.deepStrictEqual(
    ids,
    TOOLBAR.tools.map(t => t.id),
    'the panel has every tool in the table’s order, Vault note among them',
  );
  const none = await seen(page);
  assert.ok(!none.hidden && none.visible, 'with no vault the Vault note tool is in the panel');
  assert.ok(none.inactive, 'and inactive');
  assert.strictEqual(none.tip, NO_VAULT, 'its tooltip says why');
  assert.strictEqual(none.aria, NO_VAULT, 'and so does what a screen reader hears');

  await press(page, VNOTE);
  await settled(page);
  assert.strictEqual(await picker(page), 0, 'a click on it opens no picker');
  await quiet(page, 'a click');
  assert.ok(await page.$eval('#tools [data-add="pointer"]', b => b.classList.contains('on')), 'Select stays lit');

  // a tool in hand stays in hand: the click returns before anything else runs
  await page.click('#tools [data-add="note"]');
  assert.ok(await page.$eval('#tools [data-add="note"]', b => b.classList.contains('on')), 'Note is in hand');
  await press(page, VNOTE);
  await settled(page);
  assert.ok(
    await page.$eval('#tools [data-add="note"]', b => b.classList.contains('on')),
    'a click on the inactive tool leaves the tool in hand',
  );
  assert.ok(!(await seen(page)).lit, 'and does not light it');
  await page.keyboard.press('Escape');
  await still(page);

  // the key: nothing opens, Myra is quiet, and the key press is not swallowed
  await page.evaluate(() => {
    Reflect.set(window, 'altN', []);
    addEventListener('keydown', e => {
      if (e.code === 'KeyN' && e.altKey) {
        const taken: unknown = Reflect.get(window, 'altN');
        if (Array.isArray(taken)) taken.push(e.defaultPrevented);
      }
    });
  });
  await page.keyboard.press('Alt+KeyN');
  await settled(page);
  assert.strictEqual(await picker(page), 0, 'its key opens no picker');
  await quiet(page, 'its key');
  assert.deepStrictEqual(await altN(page), [false], 'and the key press is left alone');

  // 2. hover: the inactive tool answers the pointer with nothing, where an active one changes
  const dead = await hovered(page, VNOTE);
  assert.deepStrictEqual(
    { ...dead.hover, tip: '' },
    { ...dead.rest, tip: '' },
    'hovered, the inactive tool’s fill, icon and fill layer are what they are at rest',
  );
  // the key presses above leave it focused by keyboard, so rest and hover can match while both are wrong
  assert.strictEqual(dead.hover.halo, '0', 'its icon’s fill layer stays clear, hovered or focused');
  assert.strictEqual(dead.hover.fill, '0,0,0,0', 'and it has no fill under the pointer');
  assert.ok(Number(dead.rest.dim) < 0.5, `its icon is dimmed (${dead.rest.dim})`);
  assert.strictEqual(dead.rest.cursor, 'default', 'it shows the plain cursor, not a hand');
  assert.strictEqual(dead.hover.tip, NO_VAULT, 'its tooltip still shows, in full, over the dim icon');
  const live = await hovered(page, '#tools [data-add="note"]');
  assert.notStrictEqual(live.hover.fill, live.rest.fill, 'while an active tool’s fill does change when it is hovered');
  assert.strictEqual(live.rest.cursor, 'pointer', 'and shows the hand');
  assert.strictEqual(live.rest.dim, '1', 'with its icon at full strength');

  // 6. Settings → Layout → Toolbar lists it, and its switch hides it and shows it again
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="layout"]');
  await page.waitForSelector('#setTbList [data-tb="vnote"]');
  assert.ok(
    await page.$eval('#setTbList [data-tb="vnote"] input', i => i instanceof HTMLInputElement && i.checked),
    'Settings lists Vault note, switched on, with no vault connected',
  );
  await page.click('#setTbList [data-tb="vnote"] input');
  await page.waitForFunction(s => document.querySelector(s)?.hasAttribute('hidden'), VNOTE);
  await page.click('#setTbList [data-tb="vnote"] input');
  await page.waitForFunction(s => !document.querySelector(s)?.hasAttribute('hidden'), VNOTE);
  const back = await seen(page);
  assert.ok(back.inactive && back.tip === NO_VAULT, 'switched back on, it is still inactive, with its reason');
  await page.click('#setClose');

  // 3. a vault connected, and no board may read it
  const vault = sampleVault(l);
  await connectVault(page, vault);
  await page.waitForFunction(({ s, tip }) => document.querySelector(s)?.getAttribute('data-tip') === tip, {
    s: VNOTE,
    tip: NO_ACCESS,
  });
  const open = await seen(page);
  assert.ok(open.inactive && !open.hidden, 'with a vault no board may read, it is still inactive');
  assert.strictEqual(open.tip, NO_ACCESS, 'and now says the board has no access');
  assert.strictEqual(open.aria, NO_ACCESS, 'to a screen reader too');
  await press(page, VNOTE);
  await settled(page);
  assert.strictEqual(await picker(page), 0, 'a click still opens no picker');

  // 4. the board is given access, and the tool is itself again with no reload
  await giveAccess(page);
  await page.waitForFunction(s => !document.querySelector(s)?.hasAttribute('aria-disabled'), VNOTE);
  const ACTIVE = await worded(page, BUILT);
  assert.ok(ACTIVE.startsWith(`${tool.label} · `), 'the active tooltip is its name, then its key');
  const ready = await seen(page);
  assert.ok(!ready.inactive && !ready.hidden, 'once the board may read a vault it is active');
  assert.strictEqual(ready.tip, ACTIVE, 'its tooltip is its name and key again, exactly');
  assert.strictEqual(ready.aria, ACTIVE, 'and so is what a screen reader hears');
  const alive = await hovered(page, VNOTE);
  assert.notStrictEqual(alive.hover.fill, alive.rest.fill, 'it answers the pointer again');
  assert.strictEqual(alive.rest.cursor, 'pointer', 'with the hand');
  assert.strictEqual(alive.rest.dim, '1', 'and its icon at full strength');
  await page.click(VNOTE);
  await page.waitForSelector('#vaultPick');
  await page.click('#vpNo');
  await page.waitForSelector('#vaultPick', { state: 'detached' });
  await page.keyboard.press('Alt+KeyN');
  await page.waitForSelector('#vaultPick');
  assert.deepStrictEqual(
    await altN(page),
    [false, true],
    'its key is taken, as it was before this tool could be inactive',
  );
  await page.click('#vpNo');
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
} finally {
  await l.close();
}

// 5. tucked into ···, the tool's item is disabled and gives its reason. Put last in a person's own order it tucks first.
const rest = TOOLBAR.tools.map(t => t.id).filter(id => id !== 'vnote');
const t = await launch({
  boards: [board],
  open: 'b',
  settings: { toolbar: { order: [...rest, 'vnote'], chosen: true } },
});
try {
  const { page } = t;
  // a phone's sheet labels each tool with its name alone, not the reason an inactive one gives
  await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(400, 800));
  await page.waitForFunction(() => document.body.classList.contains('phone'));
  assert.strictEqual(
    await page.$eval(VNOTE, b => (b instanceof HTMLElement ? (b.dataset.name ?? '') : '')),
    'Vault note',
    'in a phone’s sheet the inactive tool is labelled by its name alone',
  );
  await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 520));
  await page.waitForFunction(() => !document.body.classList.contains('phone'));
  await page.waitForFunction(() => innerHeight === 520);
  await page.waitForFunction(s => document.querySelector(s)?.classList.contains('tb-over'), VNOTE);
  await still(page);
  const item = () =>
    page.evaluate(() => {
      const b = [...document.querySelectorAll<HTMLButtonElement>('#rowMenu button')].find(x =>
        x.textContent?.startsWith('Vault note'),
      );
      return b
        ? {
            disabled: b.disabled,
            name: b.querySelector('.tbm-row span')?.firstChild?.textContent ?? '',
            reason: b.querySelector('small')?.textContent ?? '',
          }
        : null;
    });
  await page.click('#tbMore');
  await page.waitForSelector('#rowMenu');
  assert.deepStrictEqual(
    await item(),
    { disabled: true, name: 'Vault note', reason: 'no vault connected' },
    '··· lists the inactive tool, disabled, with its reason under its name',
  );
  await page.keyboard.press('Escape');

  await connectVault(page, sampleVault(t));
  await page.waitForFunction(({ s, tip }) => document.querySelector(s)?.getAttribute('data-tip') === tip, {
    s: VNOTE,
    tip: NO_ACCESS,
  });
  await page.click('#tbMore');
  await page.waitForSelector('#rowMenu');
  assert.deepStrictEqual(
    await item(),
    { disabled: true, name: 'Vault note', reason: 'this board has no vault access' },
    'and the reason changes with a vault connected',
  );
  await page.click('#rowMenu button[disabled]', { force: true });
  await settled(page);
  assert.strictEqual(await picker(page), 0, 'choosing the disabled item opens no picker');
  await page.keyboard.press('Escape');

  await giveAccess(page);
  await page.waitForFunction(s => !document.querySelector(s)?.hasAttribute('aria-disabled'), VNOTE);
  await page.click('#tbMore');
  await page.waitForSelector('#rowMenu');
  assert.deepStrictEqual(
    await item(),
    { disabled: false, name: 'Vault note', reason: '' },
    'with access its item is enabled and has no reason',
  );
  await page.click('#rowMenu button:has-text("Vault note")');
  await page.waitForSelector('#vaultPick');
  assert.deepStrictEqual(t.errors, [], 'no errors on the page');
} finally {
  await t.close();
}
console.log('VAULT TOOL OK');
