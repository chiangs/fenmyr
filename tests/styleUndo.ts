// Undo and Redo after the card style changes. Each style gives a kanban's cards their own height, so the board is laid out again,
// and that is no change to undo: every step made before it is still there, one press each, and so is Redo.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import type { Card } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const cards: Card[] = [
  {
    id: 'kan',
    type: 'collection',
    x: 0,
    y: 0,
    w: 300,
    h: 300,
    r: 0,
    name: 'Week',
    kanban: true,
    kids: ['held'],
    colOf: { held: 0 },
    cols: 1,
    colNames: ['To do'],
    colLimit: [0],
  },
  { id: 'held', type: 'note', x: 0, y: 0, w: 240, h: 80, r: 0, color: 'mint', body: 'Bday', due: '2099-04-02' },
  { id: 'free', type: 'note', x: 500, y: 0, w: 240, h: 120, r: 0, color: 'sky', body: 'Moved about' },
];
const at = (page: Page, id: string) =>
  page.evaluate(id => window.__fenmyr.board.cards.find(c => c.id === id), id).then(c => ({ x: c?.x, h: c?.h }));
const press = async (page: Page, key: string) => {
  await page.keyboard.press(key);
  await quiet(page);
  return (await at(page, 'free')).x;
};

const c = checks();
for (const [from, to] of [
  ['raised', 'splash'],
  ['raised', 'flat'],
  ['splash', 'flat'],
] as const)
  await c.check(`${from} to ${to}: Undo and Redo go through every step made before it`, async () => {
    const l = await launch({
      boards: [{ id: 'b', name: 'B', v: BOARD_FORMAT, cards, links: [], tray: [] }],
      open: 'b',
      settings: { theme: 'light', cardStyle: from },
    });
    try {
      const { page } = l;
      await quiet(page);
      await page.evaluate(() => window.__fenmyr.selectOnly(['free']));
      const xs = [(await at(page, 'free')).x];
      for (let i = 0; i < 3; i++) xs.push(await press(page, 'Shift+ArrowRight'));
      assert.strictEqual(new Set(xs).size, 4, `three moves: ${xs}`);
      const before = await at(page, 'held');
      await page.evaluate(v => {
        const option = document.querySelector(`#cardStyleSeg [data-v="${v}"]`);
        if (option instanceof HTMLElement) option.click();
      }, to);
      await quiet(page);
      assert.notStrictEqual((await at(page, 'held')).h, before.h, 'the kanban is laid out again');
      const back = [];
      for (let i = 0; i < 3; i++) back.push(await press(page, 'Control+z'));
      assert.deepStrictEqual(back, [xs[2], xs[1], xs[0]], 'one step a press');
      const again = [];
      for (let i = 0; i < 3; i++) again.push(await press(page, 'Control+Shift+z'));
      assert.deepStrictEqual(again, [xs[1], xs[2], xs[3]], 'and forward again');
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  });
c.done();
