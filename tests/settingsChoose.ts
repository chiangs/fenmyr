// Going to a result of Settings' search, through the real field, for each kind of setting: it opens the tab, glows and
// takes the focus on its control, a section also when script draws the control later.
import assert from 'node:assert';
import type { SpeechStatus } from '../src/shared/ops.ts';
import { checks } from './support/checks.ts';
import { searchApp } from './support/settingsSearch.ts';
import { quiet, still } from './support/settled.ts';

declare global {
  interface Window {
    __speech: (status: SpeechStatus) => void;
  }
}

const l = await searchApp();
const { page, openSettings, find, state, focusedOn } = l;
const c = checks({ progress: true });
const names = () => page.locator('#setHitList .sr-name').allTextContents();
const glowing = () =>
  page.$$eval('#settings .look-here', els =>
    els.map(e => e.querySelector('b, h3, span')?.textContent?.trim() ?? e.className),
  );
const belowBand = (selector: string) =>
  page.evaluate(sel => {
    const band = document.querySelector('#settings .set-tabs-band')?.getBoundingClientRect(),
      at = document.querySelector(sel)?.getBoundingClientRect();
    return Math.round((at?.top ?? -1000) - (band?.bottom ?? 0));
  }, selector);

try {
  // first, so that whisper.cpp has never been looked for and its section has nothing in it yet
  await c.check('a section comes to the top, and takes the focus on to its control once it is drawn', async () => {
    await page.evaluate(() => {
      window.Fenmyr.speechStatus = () => new Promise<SpeechStatus>(done => (window.__speech = done));
    });
    await openSettings();
    await find('whisper');
    await page.keyboard.press('Enter');
    assert.deepStrictEqual(await glowing(), ['whisper.cpp']);
    await still(page);
    assert.strictEqual((await state()).tab, 'connections');
    // the last section of its tab, so it comes up as far as the panel scrolls
    const left = await page.evaluate(() => {
      const body = document.querySelector('#settings .set-body');
      return body ? Math.round(body.scrollHeight - body.clientHeight - body.scrollTop) : -1;
    });
    assert.strictEqual(left, 0);
    const onSection = () => page.evaluate(() => document.activeElement?.querySelector('h3')?.textContent);
    assert.strictEqual(await onSection(), 'whisper.cpp', 'the section, while there is nothing in it to focus');
    await page.evaluate(() => window.__speech({ program: null, model: 'missing' }));
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-w') === 'check');

    // chosen again, the control is there at once, and script then draws another in its place
    await openSettings();
    await find('whisper');
    await page.keyboard.press('Enter');
    await still(page);
    await page.evaluate(() => {
      document.activeElement?.setAttribute('data-old', '');
      window.__speech({ program: null, model: 'ready' });
    });
    await page.waitForFunction(() => {
      const at = document.activeElement;
      return at?.getAttribute('data-w') === 'check' && !at.hasAttribute('data-old');
    });
  });

  await c.check('a switch: Down and Enter go to it, it glows and takes the focus', async () => {
    await openSettings();
    await find('snap to');
    await page.keyboard.press('Enter');
    assert.deepStrictEqual(await glowing(), ['Snap to the grid']);
    await still(page);
    const s = await state();
    assert.deepStrictEqual([s.words, s.listed, s.tab], ['', false, 'board']);
    assert.strictEqual(await focusedOn(), 'snap');
  });

  await c.check('a segmented choice: a click goes to it, and the chosen option has the focus', async () => {
    await openSettings();
    await find('icon style');
    await page.locator('.sr', { hasText: 'Icon style' }).click();
    assert.deepStrictEqual(await glowing(), ['Icon style']);
    await still(page);
    assert.strictEqual((await state()).tab, 'appearance');
    assert.strictEqual(await focusedOn(), 'regular');
  });

  await c.check('a text input takes the focus', async () => {
    await openSettings('about');
    await find('your name');
    await page.keyboard.press('Enter');
    await still(page);
    assert.deepStrictEqual([(await state()).tab, await focusedOn()], ['general', 'setName']);
  });

  await c.check('a row whose controls sit under it gives them the focus', async () => {
    await openSettings();
    await find('colours');
    await page.locator('.sr-name', { hasText: /^Colours$/ }).click();
    await still(page);
    assert.strictEqual(await focusedOn(), 'bg');
  });

  await c.check('a shortcut goes to its line, which glows and takes the focus', async () => {
    await openSettings();
    await find('undo');
    await page.keyboard.press('Enter');
    assert.deepStrictEqual(await glowing(), ['Undo']);
    await still(page);
    assert.strictEqual((await state()).tab, 'board');
    assert.strictEqual(await page.evaluate(() => document.activeElement?.firstElementChild?.textContent), 'Undo');
    const box = await page.locator('#setKeys .sk-row', { hasText: 'Undo' }).boundingBox();
    assert.ok(box && box.y > 0 && box.y < 800, 'in view');
  });

  await c.check('a section with more below it comes to the top, under the tabs', async () => {
    await openSettings();
    await find('git and github');
    await page.keyboard.press('Enter');
    await still(page);
    const top = await belowBand('#settings section:has(#gitSetup) h3');
    assert.ok(top >= 0 && top < 40, `the heading is ${top} px under the tabs`);
  });

  await c.check('once the person does something, a redraw leaves the focus alone', async () => {
    await openSettings();
    await find('whisper');
    await page.keyboard.press('Enter');
    await still(page);
    await page.keyboard.press('Shift');
    await page.evaluate(() => window.__speech({ program: '/usr/bin/whisper-cli', model: 'ready' }));
    await quiet(page);
    assert.strictEqual(await page.evaluate(() => document.activeElement === document.body), true);
  });

  await c.check('a setting only Clear offers is found there, and gone to', async () => {
    await openSettings('appearance');
    await find('colour names');
    assert.ok(!(await names()).includes('Colour names'), 'Default does not offer it');
    await openSettings('appearance');
    await page.click('#themeLight [data-v="clear"]');
    await find('colour names');
    await page.keyboard.press('Enter');
    await still(page);
    assert.strictEqual(await focusedOn(), 'colourNames');
    await page.click('#themeLight [data-v="default"]');
  });

  c.done();
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
console.log('settingsChoose: ok');
