// With Snap to the grid on, a note made by a double-click lands on the grid: both corners are a whole number of grid pitches
// from the board's origin, wherever it is clicked and at any zoom, so cards sit on the same tiles the grid draws.
import assert from 'node:assert';
import { DEFAULT_GRID } from '../src/web/canvas/gridTile.ts';
import { launch } from './support/launch.ts';

const far = { id: 'far', type: 'note', x: 9000, y: 9000, w: 220, h: 120, r: 0, color: 'butter', text: 'Far away' },
  board = { id: 'b', name: 'B', cards: [far], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const l = await launch({ boards: [board], open: 'b', settings: { snap: true } });
try {
  const { page } = l;
  for (const [z, x, y] of [
    [1, 640, 360],
    [1, 801, 413],
    [1.37, 523, 611],
  ] as const) {
    await page.evaluate(z => {
      window.__fenmyr.view.z = z;
      window.__fenmyr.applyView();
    }, z);
    await page.mouse.dblclick(x, y);
    await page.keyboard.press('Escape');
    const made = await page.evaluate(() => {
      const note = window.__fenmyr.curBoard()?.cards.at(-1);
      return note ? { id: note.id, x: note.x, y: note.y } : null;
    });
    assert.ok(made && made.id !== 'far', `a note was made at zoom ${z}`);
    assert.strictEqual(
      made.x % DEFAULT_GRID,
      0,
      `zoom ${z}: x ${made.x} is a whole number of ${DEFAULT_GRID} px pitches`,
    );
    assert.strictEqual(made.y % DEFAULT_GRID, 0, `zoom ${z}: y ${made.y} is too`);
  }
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
console.log('gridSnapsCards: ok');
