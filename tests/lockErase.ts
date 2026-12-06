// The Draw eraser leaves a locked pen stroke on the board and in the saved file, and still erases a free one in the same
// sweep. Once the stroke is unlocked, the same sweep erases it, so the sweep really reaches it.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { at, lockKit, VIEW } from './support/lockKit.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

// a straight line through the middle of its card
const line = Array.from({ length: 60 }, (_, i) => [10 + i * 5, 30, i * 80]);
const stroke = (id: string, row: number, more: Record<string, unknown> = {}) =>
  card(id, 'drawing', { ...at(2, row), w: 320, h: 60, ow: 320, oh: 60, pts: line, ...more });

const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Lock erase',
  view: VIEW,
  cards: [stroke('L', 1, { locked: true }), stroke('F', 3)],
});
const l = await launch({ boards: [onPage], open: 'b1' });
const { page } = l;
const { mid, ids, saved } = lockKit(page, l.data);

// one sweep of the eraser down through the middle of both strokes, where they were at the start
const sweep = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.keyboard.press('p');
  await page.click('#drawbar [data-pen="eraser"]');
  await still(page);
  await page.mouse.move(from.x, from.y - 20);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y + 20, { steps: 30 });
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await still(page);
};

try {
  await still(page);
  const top = await mid('L'),
    bottom = await mid('F');
  await sweep(top, bottom);
  assert.deepStrictEqual(await ids(), ['L'], 'the sweep erases the free stroke and leaves the locked one');
  assert.deepStrictEqual(await saved(), ['L'], 'and the saved file keeps the locked one');

  await page.evaluate(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === 'L');
    if (c) c.locked = undefined;
  });
  await sweep(top, bottom);
  assert.deepStrictEqual(await ids(), [], 'unlocked, the same sweep erases it');
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('LOCK ERASE OK');
} finally {
  await l.close();
}
