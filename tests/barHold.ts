// The selection bar stays where it is while it is in use. A wire's new shape moves the wire's middle, which the bar is
// placed from, so a bar that followed at once jumped from under the pointer that chose the shape. With the pointer on
// the bar it holds still; once the pointer leaves it goes to its new place.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const cards = [
  { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  { id: 'm', type: 'note', x: 520, y: 360, w: 220, h: 120, r: 0, color: 'butter', text: 'Other' },
];
const board = {
  id: 'b',
  name: 'B',
  cards,
  links: [],
  wires: [{ id: 'w1', a: 'n', b: 'm' }],
  tray: [],
  view: { x: 300, y: 160, z: 1 },
};
const l = await launch({ boards: [board], open: 'b', settings: { keys: false } });
const { page } = l;
const c = checks();
const barBox = () =>
  page.evaluate(() => {
    const r = document.getElementById('selbar')?.getBoundingClientRect();
    if (!r) throw new Error('no selection bar');
    return { x: Math.round(r.x), y: Math.round(r.y) };
  });

try {
  await page.evaluate(() => window.__fenmyr.selectWire('w1'));
  await quiet(page);
  const before = await barBox();

  await c.check('a new shape chosen on the bar leaves the bar where it is while the pointer is on it', async () => {
    await page.click('#selbar [data-wshape] [data-v="straight"]');
    await quiet(page);
    const w = await page.evaluate(() => window.__fenmyr.curBoard().wires.find(x => x.id === 'w1'));
    assert.strictEqual(w?.bend, 0, 'Straight made the wire straight');
    assert.deepStrictEqual(await barBox(), before, 'the bar did not move');
  });

  await c.check('once the pointer leaves the bar, it goes beside the new middle', async () => {
    await page.mouse.move(before.x + 40, before.y + 400);
    await quiet(page);
    const after = await barBox();
    assert.notDeepStrictEqual(after, before, 'the bar moved to the straight wire');
  });
} finally {
  await l.close();
}
c.done();
