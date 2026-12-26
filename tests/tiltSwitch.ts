// The one tilt switch, Settings, Board, Loose, tilted cards: it shows the answer for the theme in use, one for Clear and
// Lantern and one for the other themes, and changing the theme, by a click or Alt+D, changes which. The resize corner and
// the turn dot sit on the card as it is drawn: a note straightened in Clear, a stamp that keeps its tilt with the switch
// off, and a turned wireframe box that the switch straightens.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 100, w: 220, h: 120, r: 6, color: 'sky', text: 'A tilted note' };
const stamp = {
  id: 's',
  type: 'stamp',
  x: 300,
  y: 100,
  w: 56,
  h: 56,
  r: 30,
  tilted: true,
  color: 'white',
  emoji: '⭐',
};
const box = { id: 'w', type: 'box', x: 420, y: 100, w: 160, h: 100, r: 0, rot: 20 };
const board = {
  id: 'b',
  name: 'B',
  cards: [note, stamp, box],
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};
const CLEAR = { theme: 'light', lightTheme: 'clear' };
const WORDS = {
  ordinary: 'Off sits every card straight. A stamp keeps its tilt.',
  straight: 'This theme sits cards straight unless this is on. A stamp keeps its tilt.',
};

const turnOf = (page: Page, id: string) =>
  page.evaluate(sel => {
    const card = document.querySelector<HTMLElement>(sel);
    return card ? getComputedStyle(card).rotate : '';
  }, `#cards [data-id="${id}"]`);
const straight = (rotate: string) => rotate === 'none' || rotate === '0deg';
const saved = (page: Page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('fenmyr:settings') || '{}');
    return { tilt: s.tilt, tiltClear: s.tiltClear };
  });
const theSwitch = (page: Page) =>
  page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#tiltSwitch');
    return {
      stands: input?.dataset.set,
      on: input?.checked,
      words: document.querySelector('#tiltWords')?.textContent,
    };
  });

const c = checks();

await c.check('the switch shows and changes the answer for the theme in use', async () => {
  const l = await launch({ boards: [board], open: 'b', settings: { ...CLEAR, tilt: true } });
  try {
    const { page } = l;
    const tab = (name: string) => page.click(`#setTabs [data-tab="${name}"]`);
    await page.click('#gearBtn');
    await tab('board');
    assert.deepStrictEqual(await theSwitch(page), { stands: 'tiltClear', on: false, words: WORDS.straight }, 'Clear');

    await page.click('#tiltSwitch');
    await still(page);
    assert.strictEqual(await turnOf(page, 'n'), '6deg', 'turned on in Clear, the note tilts');
    assert.deepStrictEqual(await saved(page), { tilt: true, tiltClear: true }, 'and Clear’s answer is saved');
    await page.click('#tiltSwitch');
    await still(page);
    assert(straight(await turnOf(page, 'n')), 'turned off again, it sits straight');

    await tab('appearance');
    await page.click('#themeLight [data-v="midsummer"]');
    await tab('board');
    assert.deepStrictEqual(await theSwitch(page), { stands: 'tilt', on: true, words: WORDS.ordinary }, 'Midsummer');
    await still(page);
    assert.strictEqual(await turnOf(page, 'n'), '6deg', 'where the note tilts');

    await tab('appearance');
    await page.click('#settings [data-seg="theme"] [data-v="dark"]');
    await tab('board');
    assert.deepStrictEqual(await theSwitch(page), { stands: 'tilt', on: true, words: WORDS.ordinary }, 'Default dark');
    await page.click('#tiltSwitch');
    await still(page);
    assert(straight(await turnOf(page, 'n')), 'turned off in Default dark, the note sits straight');
    assert.deepStrictEqual(await saved(page), { tilt: false, tiltClear: false }, 'saved, with Clear’s answer alone');

    await tab('appearance');
    await page.click('#settings [data-seg="theme"] [data-v="light"]');
    await page.click('#themeLight [data-v="clear"]');
    await tab('board');
    await page.click('#tiltSwitch');
    await tab('appearance');
    await page.click('#themeLight [data-v="midsummer"]');
    await tab('board');
    assert.deepStrictEqual(await theSwitch(page), { stands: 'tilt', on: false, words: WORDS.ordinary }, 'kept off');
    assert.deepStrictEqual(await saved(page), { tilt: false, tiltClear: true }, 'both are saved');
  } finally {
    await l.close();
  }
});

await c.check('Alt+D changes which answer is in use', async () => {
  const l = await launch({ boards: [board], open: 'b', settings: { ...CLEAR, tilt: true } });
  try {
    const { page } = l;
    assert(straight(await turnOf(page, 'n')), 'Clear sits the note straight');
    await page.keyboard.press('Alt+d');
    await still(page);
    assert.strictEqual(await turnOf(page, 'n'), '6deg', 'Default dark tilts it');
    assert.deepStrictEqual(await theSwitch(page), { stands: 'tilt', on: true, words: WORDS.ordinary });
    await page.keyboard.press('Alt+d');
    await still(page);
    assert(straight(await turnOf(page, 'n')), 'Clear sits it straight again');
    assert.deepStrictEqual(await theSwitch(page), { stands: 'tiltClear', on: false, words: WORDS.straight });
  } finally {
    await l.close();
  }
});

// how far the resize corner and the turn dot are from the bottom right corner and the top middle of the card as it is
// drawn, in screen pixels
const gaps = async (page: Page, id: string) => {
  await page.evaluate(i => window.__fenmyr.selectOnly([i]), id);
  await still(page);
  return page.evaluate(sel => {
    const card = document.querySelector<HTMLElement>(sel);
    const world = card?.closest<HTMLElement>('#world');
    if (!card || !world) throw new Error(`no card at ${sel}`);
    const pointIn = (parent: HTMLElement, left: string, top: string) => {
      const mark = document.createElement('div');
      mark.style.cssText = `position:absolute;width:0;height:0;left:${left};top:${top}`;
      parent.append(mark);
      const { x, y } = mark.getBoundingClientRect();
      mark.remove();
      return { x, y };
    };
    const gap = (handle: string, left: string, top: string) => {
      const h = document.querySelector<HTMLElement>(handle);
      if (!h?.classList.contains('on')) throw new Error(`${handle} is not up`);
      const at = pointIn(world, h.style.left, h.style.top),
        drawn = pointIn(card, left, top);
      return Math.round(Math.hypot(at.x - drawn.x, at.y - drawn.y));
    };
    return { corner: gap('#rh', '100%', '100%'), dot: gap('#mrot', '50%', '0') };
  }, `#cards [data-id="${id}"]`);
};

for (const [name, settings, id, turned] of [
  ['a tilted note in Clear', { ...CLEAR, tilt: true }, 'n', false],
  ['a tilted stamp with the switch off in Default', { theme: 'light', tilt: false }, 's', true],
  ['a turned wireframe box with the switch off in Clear', { ...CLEAR, tilt: true }, 'w', false],
] as const)
  await c.check(`the resize corner and the turn dot sit on ${name}`, async () => {
    const l = await launch({ boards: [board], open: 'b', settings });
    try {
      assert.strictEqual(!straight(await turnOf(l.page, id)), turned, `drawn ${turned ? 'tilted' : 'straight'}`);
      const got = await gaps(l.page, id);
      assert(got.corner <= 2 && got.dot <= 2, `off the card by ${got.corner} px (corner), ${got.dot} px (dot)`);
    } finally {
      await l.close();
    }
  });

c.done();
console.log('TILT SWITCH OK');
