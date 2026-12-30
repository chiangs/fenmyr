// Placing one screen after another: taking the screen tool closes the Pieces picker, which would sit where the next
// screen goes, by W, by the Wireframe button and by a device in the mode bar's row. A click where the picker was then
// places a screen, and the picker opens beside that one. Box and Text leave it open, since they go on its screen.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { calm } from './support/calm.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';

// the launcher waits for a card, so one lies far out of view
const far = { id: 'far', type: 'note', x: -4000, y: -4000, w: 220, h: 120, r: 0, color: 'white', text: 'far away' };
const board = { id: 'wf', name: 'Wire', cards: [far], links: [], tray: [], view: { x: 0, y: 0, z: 0.5 } };
const l = await launch({ boards: [board], open: 'wf' });
const { page } = l;
const open = () => page.evaluate(() => !document.getElementById('piecePick')?.hidden);
const inHand = () => page.evaluate(() => document.getElementById('ghost')?.className ?? '');
const screens = () =>
  page.evaluate(() => window.__fenmyr.curBoard()?.cards.flatMap(c => (c.type === 'screen' ? [c.id] : [])) ?? []);
const key = async (k: string) => {
  await page.keyboard.press(k);
  await still(page);
};
const click = async (at: { x: number; y: number }) => {
  await page.mouse.click(at.x, at.y);
  await calm(page);
};

const ways: [string, (page: Page) => Promise<void>][] = [
  ['W', () => key('w')],
  ['the Wireframe button', p => p.click('#tools [data-add="frame"]')],
  // R puts the row up and leaves the picker open, so the device is what closes it
  [
    'a device in the row',
    async p => {
      await key('r');
      assert.ok(await open(), 'R leaves the picker open');
      await p.click('#screenbar [data-dev="iPhone"]');
    },
  ],
];

// an empty board with one screen placed on it and the picker open beside it
const c = checks({
  before: async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(async () => {
      const id = 'again';
      await window.Fenmyr.save({ id, name: id, cards: [], wires: [], tray: [] });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard(id);
      Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 0.5 });
      window.__fenmyr.applyView();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await calm(page);
    await key('w');
    await click({ x: 420, y: 200 });
    assert.deepStrictEqual([(await screens()).length, await open()], [1, true], 'one screen, the picker beside it');
  },
});

try {
  for (const [w, h] of [
    [1280, 800],
    [1720, 1000],
  ] as const) {
    await l.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0]?.setSize(w, h), [
      w,
      h,
    ] as const);
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [w, h] as const);
    for (const [name, take] of ways)
      await c.check(`${name} closes the picker, and a click where it was places a screen, at ${w} × ${h}`, async () => {
        const was = await rect(page, '#piecePick'),
          [first] = await screens();
        await take(page);
        await still(page);
        assert.ok((await inHand()).includes('frame'), 'the screen tool is in hand');
        assert.ok(!(await open()), 'the picker is closed');
        await click({ x: was.x + was.width / 2, y: was.y + 40 });
        const now = await screens(),
          placed = now.filter(id => id !== first);
        assert.strictEqual(placed.length, 1, 'the click places a screen');
        assert.deepStrictEqual(await page.evaluate(() => [...window.__fenmyr.sel]), placed, 'and selects it');
        assert.ok(await open(), 'and the picker opens again for it');
      });
  }
  for (const [name, k] of [
    ['Box', 'r'],
    ['Text', 'x'],
  ] as const)
    await c.check(`${name} leaves the picker open`, async () => {
      await key(k);
      assert.ok((await inHand()).includes(name.toLowerCase()), `${name} is in hand`);
      assert.ok(await open(), 'the picker is open');
    });
  assert.deepStrictEqual(l.errors, []);
  c.done();
} finally {
  await l.close();
}
