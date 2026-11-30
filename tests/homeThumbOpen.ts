// Home draws the board that is open from what is on screen, not from disk, which lags a move made less than 400 ms
// before the click. The card is dragged and Home is clicked at once, so the save has not landed.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { rect } from './support/settled.ts';

const card = (id: string, x: number) => ({
  id,
  type: 'shape',
  x,
  y: 0,
  w: 160,
  h: 160,
  r: 0,
  color: 'white',
  shape: 'circle',
});
const board = { id: 'thumb', name: 'Thumb', cards: [card('a', 0), card('b', 600)], wires: [], tray: [] };

const l = await launch({ boards: [board], open: board.id, settings: { ai: false } });
const { page } = l;

try {
  const from = await rect(page, '#cards [data-id="a"]');
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 150, y, { steps: 5 });
  await page.mouse.up();
  await page.click('#homeBtn');
  await page.waitForSelector('#homeGrid .tile-art svg rect');

  const seen = await page.evaluate(() => {
    const drawn = Number(document.querySelector('#homeGrid .tile-art svg rect')?.getAttribute('x'));
    const open = window.__fenmyr.curBoard().cards.find(c => c.id === 'a')?.x;
    return { drawn, open };
  });
  assert.ok(seen.open !== undefined && seen.open > 50, `dragging moved the card to ${seen.open}`);
  assert.strictEqual(
    seen.drawn,
    seen.open,
    `the thumbnail draws the card at ${seen.drawn}, where the board has it at ${seen.open}`,
  );
} finally {
  await l.close();
}
