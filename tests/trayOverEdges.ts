// Unsorted is the drop target only where the panel is: with it on the left or on the right, a card or a picture file
// released level with it but over the board stays on the board, one released over it goes in, a card dragged out of it
// at its own height lands on the board, and the panel lights up only while the pointer is over it.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const note = (id: string, text: string) => ({
  id,
  type: 'note',
  x: 0,
  y: 0,
  w: 220,
  h: 120,
  r: 0,
  color: 'white',
  text,
});

// a board with one card, and one more in Unsorted, with the panel on the given side
async function open(side: 'left' | 'right') {
  const layout =
    side === 'left' ? { left: ['layers', 'tray'], right: ['colors'] } : { left: ['layers'], right: ['tray'] };
  const l = await launch({
    boards: [
      {
        id: 'b',
        name: 'b',
        cards: [note('n', 'On the board')],
        links: [],
        tray: [note('t', 'In Unsorted')],
        view: { x: 0, y: 0, z: 1 },
      },
    ],
    open: 'b',
    settings: { layout },
  });
  await still(l.page);
  return l;
}
const centre = (r: { x: number; y: number; width: number; height: number }) => ({
  x: r.x + r.width / 2,
  y: r.y + r.height / 2,
});
const drag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
};
const where = (page: Page) =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return { cards: b.cards.map(c => c.id), tray: b.tray.map(c => c.id) };
  });
const lit = (page: Page) => page.evaluate(() => document.getElementById('tray')?.classList.contains('drop') ?? false);
const dropFile = (page: Page, at: { x: number; y: number }) =>
  page.evaluate(
    ([png, x, y]) => {
      const bytes = Uint8Array.from(atob(String(png)), ch => ch.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], 'dot.png', { type: 'image/png' }));
      // the stage is what hears a drop, whatever the page puts over part of it, so the point alone decides where it goes
      const target = document.getElementById('stage');
      target?.dispatchEvent(
        new DragEvent('drop', {
          dataTransfer: dt,
          clientX: Number(x),
          clientY: Number(y),
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    [PNG, at.x, at.y],
  );

for (const side of ['left', 'right'] as const) {
  const l = await open(side);
  const { page } = l;
  try {
    const tray = await rect(page, '#tray');
    const inside = centre(tray);
    // level with the panel, a good way from it, over the board
    const beside = { x: side === 'left' ? tray.x + tray.width + 420 : tray.x - 420, y: inside.y };
    assert.ok(beside.x > 0 && beside.x < 1400, `${side}: the point beside the panel is on the page`);
    const card = centre(await rect(page, '.card[data-id="n"]'));

    await drag(page, card, beside);
    assert.strictEqual(
      await lit(page),
      false,
      `${side}: the panel is not lit while the card is level with it, far away`,
    );
    await page.mouse.up();
    await still(page);
    assert.deepStrictEqual((await where(page)).tray, ['t'], `${side}: a card released beside the panel is not sent in`);
    assert.ok((await where(page)).cards.includes('n'), `${side}: it stays on the board`);

    const moved = centre(await rect(page, '.card[data-id="n"]'));
    await drag(page, moved, inside);
    assert.strictEqual(await lit(page), true, `${side}: the panel lights while the card is over it`);
    await page.mouse.up();
    await still(page);
    assert.deepStrictEqual((await where(page)).cards, [], `${side}: a card released over the panel goes into it`);
    assert.deepStrictEqual((await where(page)).tray.sort(), ['n', 't'], `${side}: both are in Unsorted`);

    // out of the panel and onto the board at the panel's own height
    const item = centre(await rect(page, '#tray .tray-item'));
    await drag(page, item, beside);
    await page.mouse.up();
    await still(page);
    assert.strictEqual(
      (await where(page)).cards.length,
      1,
      `${side}: a card dragged out level with the panel lands on the board`,
    );
    assert.strictEqual((await where(page)).tray.length, 1, `${side}: and leaves Unsorted`);

    // a picture file
    await dropFile(page, beside);
    await page.waitForFunction(() => window.__fenmyr.curBoard().cards.length === 2);
    assert.strictEqual(
      (await where(page)).tray.length,
      1,
      `${side}: a file dropped beside the panel goes on the board`,
    );
    await dropFile(page, inside);
    await page.waitForFunction(() => window.__fenmyr.curBoard().tray.length === 2);
    assert.strictEqual((await where(page)).cards.length, 2, `${side}: a file dropped on the panel goes to Unsorted`);
  } finally {
    await l.close();
  }
}
console.log('TRAY OVER EDGES OK');
