// Esc closes Settings from its fields that keep other keys to themselves: the name field and the birthday menus.
// Typing a name still triggers no shortcut.
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const note = { id: 'n1', type: 'note', x: 300, y: 200, w: 220, h: 120, body: 'A card' };
const l = await launch({ boards: [{ id: 'b', name: 'Esc', cards: [note], links: [], tray: [] }], open: 'b' });
const { page } = l;
const c = checks({ progress: true });

const settingsOn = () => page.evaluate(() => !!document.getElementById('settings')?.classList.contains('on'));
async function openSettings() {
  await quiet(page); // focus leaves a field of a Settings that has just closed only once it has
  await page.keyboard.press('Control+,');
  await page.waitForFunction(() => document.getElementById('settings')?.classList.contains('on'));
  await quiet(page);
}

try {
  await quiet(page);
  await c.check('typing a name in Settings triggers no shortcut, and Esc there closes Settings', async () => {
    await openSettings();
    await page.locator('#setName').fill('');
    await page.locator('#setName').focus();
    await page.keyboard.type('Nan');
    const typed = {
      value: await page.locator('#setName').inputValue(),
      open: await settingsOn(),
      cards: await page.locator('#cards .card').count(),
    };
    if (typed.value !== 'Nan' || !typed.open || typed.cards !== 1)
      throw new Error(`typing “Nan” left ${JSON.stringify(typed)}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('settings')?.classList.contains('on'), null, {
      timeout: 3000,
    });
  });

  await c.check('Esc in the birthday month menu closes Settings', async () => {
    await openSettings();
    await page.locator('#setBdMonth').focus();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('settings')?.classList.contains('on'), null, {
      timeout: 3000,
    });
  });
  if (await settingsOn()) await page.keyboard.press('Escape');
  c.done();
} finally {
  await l.close();
}
