// A drag the system takes back (a touch taken by a gesture, a pen leaving the screen) ends as cleanly as one let go: for
// cards moved on the board, an idea dragged out of Unsorted, the colour picker's brightness bar and a box drawn on the board,
// a pointercancel after the press and a move leaves nothing held or drawn, and a later move of the same pointer changes
// nothing. The press and moves are the real mouse; the cancel is dispatched, as no input device can be told to send one.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { type Rect, rect, still } from './support/settled.ts';

const note = (id: string, x: number, y: number) => ({
  id,
  type: 'note',
  x,
  y,
  w: 220,
  h: 120,
  r: 0,
  color: 'white',
  text: id,
});
const l = await launch({
  boards: [
    {
      id: 'b',
      name: 'b',
      cards: [note('n', 120, 120), { id: 'c', type: 'colour', x: 420, y: 120, w: 120, h: 150, r: 0, hex: '#336699' }],
      links: [],
      tray: [note('t', 0, 0)],
      view: { x: 0, y: 0, z: 1 },
    },
  ],
  open: 'b',
  settings: { layout: { left: ['layers', 'tray'], right: ['colors'] } },
});
const { page } = l;

const centre = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
// the pointer the real mouse presses with, read from the press itself
await page.evaluate(() => {
  addEventListener('pointerdown', e => Reflect.set(window, 'testPointer', e.pointerId), true);
});
// the system taking the pointer back, at what is under it, as Chromium sends it
const cancel = (page: Page, at: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => {
    const pointerId = Number(Reflect.get(window, 'testPointer'));
    const under = document.elementFromPoint(x, y) ?? document.body;
    under.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true, clientX: x, clientY: y }));
  }, at);
const board = () =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return {
      cards: b.cards.map(c => `${c.id}@${Math.round(c.x)},${Math.round(c.y)}`),
      tray: b.tray.map(c => c.id),
      hex: b.cards.find(c => c.type === 'colour')?.hex,
      sel: [...window.__fenmyr.sel],
    };
  });
const bareBoard = () =>
  page.evaluate(() => {
    for (let y = 520; y < innerHeight - 140; y += 20)
      for (let x = 640; x < innerWidth - 340; x += 20)
        if (document.elementFromPoint(x, y)?.id === 'stage') return { x, y };
    throw new Error('no bare board');
  });

const c = checks({
  before: () => still(page),
  // the real mouse is still down after a cancel; letting it go must change nothing either
  after: async () => {
    await page.mouse.up();
    await page.evaluate(() => {
      if (document.getElementById('cpop')?.classList.contains('on')) document.getElementById('cpDone')?.click();
    });
    await still(page);
  },
});

await still(page);

await c.check('cards moved on the board and cancelled stay put, and a later move leaves them', async () => {
  const from = centre(await rect(page, '.card[data-id="n"]'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 90, from.y + 50, { steps: 6 });
  const lifted = () =>
    page.evaluate(() => ({
      dragging: document.querySelectorAll('.card.dragging').length,
      stage: document.getElementById('stage')?.classList.contains('dragging-cards') ?? false,
    }));
  assert.deepStrictEqual(await lifted(), { dragging: 1, stage: true }, 'the card is lifted while it is moved');
  await cancel(page, { x: from.x + 90, y: from.y + 50 });
  assert.deepStrictEqual(await lifted(), { dragging: 0, stage: false }, 'it is set down when the drag is cancelled');
  const after = (await board()).cards;
  await page.mouse.move(from.x + 300, from.y + 200, { steps: 4 });
  assert.deepStrictEqual((await board()).cards, after, 'a later move does not carry it on');
});

await c.check('an idea dragged out of Unsorted and cancelled lands nowhere and leaves no ghost', async () => {
  const from = centre(await rect(page, '#tray .tray-item')),
    to = await bareBoard(),
    before = await board();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  const ghosts = () => page.evaluate(() => document.querySelectorAll('body > .tray-item').length);
  assert.strictEqual(await ghosts(), 1, 'the idea rides the pointer while it is dragged');
  await cancel(page, to);
  assert.strictEqual(await ghosts(), 0, 'the ghost goes when the drag is cancelled');
  await page.mouse.move(to.x + 60, to.y + 40, { steps: 4 });
  assert.strictEqual(await ghosts(), 0, 'a later move brings no ghost back');
  await page.mouse.up();
  await still(page);
  assert.deepStrictEqual(await board(), before, 'nothing left Unsorted, not even when the mouse is let go');
  const faded = await page.evaluate(() => document.querySelector<HTMLElement>('#tray .tray-item')?.style.opacity);
  assert.strictEqual(faded, '', 'the idea in Unsorted is no longer faded');
});

await c.check('the colour picker stops following a pointer that was cancelled', async () => {
  const chip = centre(await rect(page, '.card[data-id="c"] .chipcol'));
  await page.mouse.click(chip.x, chip.y);
  await page.waitForFunction(() => document.getElementById('cpop')?.classList.contains('on'));
  await still(page);
  const bar = await rect(page, '#bright'),
    y = bar.y + bar.height / 2,
    at = (k: number) => bar.x + bar.width * k;
  await page.mouse.move(at(0.3), y);
  await page.mouse.down();
  await page.mouse.move(at(0.8), y, { steps: 4 });
  const held = (await board()).hex;
  assert.notStrictEqual(held, '#336699', 'the bar changes the colour while it is dragged');
  await cancel(page, { x: at(0.8), y });
  await page.mouse.move(at(0.95), y, { steps: 4 });
  assert.strictEqual((await board()).hex, held, 'a later move does not change the colour');
});

await c.check('a box drawn on the board and cancelled goes, and a later move draws none', async () => {
  // a press inside the selection's outline would carry the selection instead of drawing a box
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fenmyr.sel.length === 0);
  const from = await bareBoard();
  const shown = () =>
    page.evaluate(() => getComputedStyle(document.getElementById('marquee') ?? document.body).display);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 260, from.y - 260, { steps: 6 });
  assert.notStrictEqual(await shown(), 'none', 'the box shows while it is drawn');
  await cancel(page, { x: from.x - 260, y: from.y - 260 });
  const held = (await board()).sel;
  assert.strictEqual(await shown(), 'none', 'the box goes when the drag is cancelled');
  await page.mouse.move(from.x - 400, from.y - 400, { steps: 4 });
  assert.strictEqual(await shown(), 'none', 'a later move draws no box');
  assert.deepStrictEqual((await board()).sel, held, 'nor changes what the box had selected');
});

await l.close();
c.done();
console.log('DRAG CANCEL OK');
