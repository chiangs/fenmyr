// Corners has a Reset, as Tilt has: the last thing in the dropdown's top row, drawn as Tilt's in every look. It puts the
// selected cards' corners back to the corners a new one of its kind is made with (a screen its device's, a picture a
// little round, a box the Box tool's 6), shows that in the open dropdown and on its button, and undoes in one step.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' } },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' } },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' } },
] as const;
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const cards = [
  { id: 'bx', type: 'box', x: 0, y: 0, w: 160, h: 100, r: 0, radius: 24 },
  { id: 'S', type: 'screen', x: 400, y: -300, w: 393, h: 852, r: 0, device: 'iPhone', radius: 10, name: 'S' },
  { id: 'img', type: 'image', x: 0, y: 300, w: 200, h: 150, r: 0, src: PNG, radius: 30 },
  { id: 'n', type: 'note', x: 0, y: -300, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
];
const board = { id: 'b', name: 'B', cards, links: [], wires: [], tray: [], view: { x: 300, y: 350, z: 0.6 } };
const c = checks();

const LOOK_KEYS = ['height', 'padding', 'border-radius', 'background-color', 'box-shadow', 'font', 'color'];
// how a Reset button is drawn, and its words
const drawnAs = (page: Page, sel: string) =>
  page.evaluate(
    ([sel, keys]) => {
      const b = document.querySelector(sel);
      if (!b) throw new Error(`no ${sel}`);
      const s = getComputedStyle(b);
      return { words: b.textContent?.trim(), look: keys.map(k => `${k}: ${s.getPropertyValue(k)}`) };
    },
    [sel, LOOK_KEYS] as const,
  );
const radiusOf = (page: Page, id: string) =>
  page.evaluate(id => window.__fenmyr.curBoard().cards.find(x => x.id === id)?.radius, id);
const shown = (page: Page) =>
  page.evaluate(() => ({
    open: !!document.querySelector('.sb-popw.open .sb-pop-corners'),
    button: document.querySelector('#selbar [data-pop="corners"] b')?.textContent,
    field: document.querySelector<HTMLInputElement>('#selbar [data-corners-num]')?.value,
    chip: document.querySelector<HTMLElement>('#selbar [data-corners].on')?.dataset.corners,
    home: document.querySelector('#selbar [data-corners-reset]')?.classList.contains('on'),
  }));

for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...look.settings } });
  const { page } = l;
  const openCorners = async (id: string) => {
    await page.keyboard.press('Escape');
    await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
    await quiet(page);
    // a screen opens the Pieces picker, which leaves the bar too little room in Clear's wider buttons
    await page.evaluate(() => document.querySelector<HTMLElement>('#piecePick:not([hidden]) [data-pk-close]')?.click());
    await quiet(page);
    await page.click('#selbar [data-pop="corners"]');
    await still(page);
  };
  try {
    await c.check(`${look.name}: Reset ends the top row, with Tilt's words and look`, async () => {
      await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
      await quiet(page);
      await page.click('#selbar [data-sb="tiltpop"]');
      await still(page);
      await page.mouse.move(5, 5);
      await still(page);
      const tilt = await drawnAs(page, '#tiltPop .tilt-row > button');
      await openCorners('bx');
      const last = await page.evaluate(() => {
        const row = document.querySelector('#selbar .sb-pop-corners .sbc-top');
        return row?.lastElementChild?.matches('[data-corners-reset]');
      });
      assert.ok(last, 'Reset is the last thing in the top row');
      assert.deepStrictEqual(
        await drawnAs(page, '#selbar [data-corners-reset]'),
        tilt,
        "as Tilt's Reset, not yet at home",
      );
    });

    await c.check(
      `${look.name}: Reset gives a box the Box tool's corners, shows it, keeps the dropdown open and undoes in one step`,
      async () => {
        await openCorners('bx');
        assert.deepStrictEqual(await shown(page), { open: true, button: '24', field: '24', chip: '24', home: false });
        await page.click('#selbar [data-corners-reset]');
        await still(page);
        assert.strictEqual(await radiusOf(page, 'bx'), 6, 'the corners a new box is made with');
        assert.deepStrictEqual(await shown(page), { open: true, button: '6', field: '6', chip: undefined, home: true });
        await page.keyboard.press('Escape');
        await page.keyboard.press('Control+z');
        await quiet(page);
        assert.strictEqual(await radiusOf(page, 'bx'), 24, 'one undo brings the corners back');
      },
    );

    await c.check(`${look.name}: Reset gives a screen its device's corners and a picture its own`, async () => {
      await openCorners('S');
      await page.click('#selbar [data-corners-reset]');
      await still(page);
      assert.strictEqual(await radiusOf(page, 'S'), 44, "an iPhone screen's corners");
      assert.deepStrictEqual(await shown(page), { open: true, button: '44', field: '44', chip: undefined, home: true });
      await openCorners('img');
      await page.click('#selbar [data-corners-reset]');
      await still(page);
      assert.strictEqual(await radiusOf(page, 'img'), 12, 'the corners a new picture is made with');
      assert.deepStrictEqual(await shown(page), { open: true, button: '12', field: '12', chip: '12', home: true });
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+z');
      await quiet(page);
      await page.keyboard.press('Control+z');
      await quiet(page);
      assert.deepStrictEqual(
        [await radiusOf(page, 'img'), await radiusOf(page, 'S')],
        [30, 10],
        'each undoes in one step',
      );
    });
  } finally {
    await l.close();
  }
}
c.done();
