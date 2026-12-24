// Corners has a Reset, as Tilt has: the last thing in the dropdown's top row, drawn as Tilt's in every look. It puts the
// selected cards' corners back to the corners each was made with (a piece's box its own, a web screen 12, the Box tool's
// box 6), shows that in the open dropdown and on its button, and undoes in one step. A card made before cards remembered
// their corners gets what a new one of its kind is made with (a screen its device's, a picture a little round, a box 6).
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
    // closing it hands the keyboard to the bar's Pieces button, and a bar the keyboard is on keeps the rows it was placed with
    // beside the picker, two in Clear, whose dropdown then reaches under the toolbar, until the keyboard leaves it
    await page.evaluate(() =>
      document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined,
    );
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

// what each card is made with is the same in every look, so one look proves it
{
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, theme: 'light' } });
  const { page } = l;
  const openCorners = async (id: string) => {
    await page.keyboard.press('Escape');
    await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
    await quiet(page);
    await page.evaluate(() => document.querySelector<HTMLElement>('#piecePick:not([hidden]) [data-pk-close]')?.click());
    await quiet(page);
    // closing it hands the keyboard to the bar's Pieces button, and a bar the keyboard is on keeps the rows it was placed with
    // beside the picker, two in Clear, whose dropdown then reaches under the toolbar, until the keyboard leaves it
    await page.evaluate(() =>
      document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined,
    );
    await quiet(page);
    await page.click('#selbar [data-pop="corners"]');
    await still(page);
  };
  // square its corners with the dropdown's 0, then Reset: what it ends at, and whether Reset then shows it at home
  const squareThenReset = async (id: string) => {
    await openCorners(id);
    await page.click('#selbar [data-corners="0"]');
    await quiet(page);
    const squared = await radiusOf(page, id);
    await openCorners(id);
    await page.click('#selbar [data-corners-reset]');
    await still(page);
    return { squared, reset: await radiusOf(page, id), home: (await shown(page)).home };
  };
  try {
    await c.check("Reset gives a piece's box the corners the piece made it with, and copies keep them", async () => {
      const id = await page.evaluate(() => {
        const made = window.__fenmyr.placePiece('Search', { x: -500, y: 0 });
        return made.find(c => c.type === 'box')?.id;
      });
      assert.ok(id, 'the Search piece has a box');
      assert.strictEqual(await radiusOf(page, id), 22);
      assert.deepStrictEqual(await squareThenReset(id), { squared: 0, reset: 22, home: true });
      await page.keyboard.press('Escape');
      await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
      await quiet(page);
      await page.keyboard.press('Control+c');
      await page.keyboard.press('Control+v');
      await quiet(page);
      // the box comes with the rest of its piece, as a copy of a grouped card does
      const copy = await page.evaluate(id => {
        const boxes = window.__fenmyr.curBoard().cards.filter(c => c.type === 'box' && c.id !== id);
        return boxes.at(-1)?.startRadius;
      }, id);
      assert.strictEqual(copy, 22, 'a pasted copy keeps them');
    });

    await c.check("Reset gives a web screen of Myra's the 12 it was made with, not its device's", async () => {
      await page.keyboard.press('Escape');
      await page.evaluate(() =>
        window.__fenmyr.applyMyra({
          say: 'A page.',
          screens: [{ name: 'Web', device: 'Desktop', items: [{ piece: 'Header' }] }],
        }),
      );
      await quiet(page);
      const id = await page.evaluate(
        () => window.__fenmyr.curBoard().cards.find(c => c.type === 'screen' && c.name === 'Web')?.id,
      );
      assert.ok(id, 'the screen is made');
      assert.strictEqual(await radiusOf(page, id), 12);
      assert.deepStrictEqual(await squareThenReset(id), { squared: 0, reset: 12, home: true });
    });

    await c.check(
      'Reset gives a box from the Box tool the 6 it was made with, and an older box falls back',
      async () => {
        await page.keyboard.press('Escape');
        await page.evaluate(() => window.__fenmyr.selectOnly([]));
        await page.keyboard.press('r');
        await still(page);
        await page.mouse.click(1000, 620);
        await quiet(page);
        const id = await page.evaluate(() => {
          const c = window.__fenmyr.curBoard().cards.at(-1);
          return c?.type === 'box' ? c.id : undefined;
        });
        assert.ok(id, 'a click with R makes a box');
        assert.strictEqual(await radiusOf(page, id), 6);
        assert.deepStrictEqual(await squareThenReset(id), { squared: 0, reset: 6, home: true });
        // the board's own box was written before cards remembered their corners
        assert.deepStrictEqual(await squareThenReset('bx'), { squared: 0, reset: 6, home: true });
      },
    );
  } finally {
    await l.close();
  }
}
c.done();
