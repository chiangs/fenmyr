// The selection bar stays where it is while it is in use. A wire's new shape moves the wire's middle, which the bar is
// placed from, so a bar that followed at once jumped from under the pointer that chose the shape. With the pointer on
// the bar it holds still; once the pointer leaves it goes to its new place.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const cards = [
  { id: 'n', type: 'note', x: -300, y: 450, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  { id: 'm', type: 'note', x: 300, y: 700, w: 220, h: 120, r: 0, color: 'butter', text: 'Other' },
  // a screen left of the notes, tall enough that the picker docked beside it ends above the bar under it, a piece on it and
  // a piece beside it
  { id: 'S', type: 'screen', x: 700, y: -300, w: 393, h: 600, r: 0, device: 'iPhone', radius: 10, name: 'S' },
  { id: 'p', type: 'box', x: 740, y: 150, w: 160, h: 60, r: 0, onFrame: 'S' },
  { id: 'q', type: 'box', x: 1120, y: 200, w: 160, h: 100, r: 0 },
];
const board = {
  id: 'b',
  name: 'B',
  cards,
  links: [],
  wires: [{ id: 'w1', a: 'n', b: 'm' }],
  tray: [],
  view: { x: 300, y: 350, z: 0.6 },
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

// the bar's box as it was placed, with the pointer on it and once the pointer has left it again
async function pointedAt(select: () => Promise<unknown>) {
  await page.keyboard.press('Escape');
  await page.mouse.move(1, 450);
  await select();
  await quiet(page);
  const placed = await page.evaluate(() => {
    const r = document.getElementById('selbar')?.getBoundingClientRect();
    if (!r) throw new Error('no selection bar');
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  // four fifths of the way along, so a bar that jumped sideways by less than that is still under the pointer and stays
  // there to be measured, rather than leave the pointer and come straight back
  const at = { x: placed.x + (placed.w * 4) / 5, y: placed.y + placed.h / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.move(at.x + 2, at.y);
  await quiet(page);
  const on = await barBox(),
    hovered = await page.evaluate(() => !!document.getElementById('selbar')?.matches(':hover'));
  await page.mouse.move(1, 450);
  await quiet(page);
  return { placed: { x: Math.round(placed.x), y: Math.round(placed.y) }, on, off: await barBox(), hovered };
}

const stays = (seen: Awaited<ReturnType<typeof pointedAt>>) => {
  assert.ok(seen.hovered, 'the pointer is on the bar');
  assert.deepStrictEqual(seen.on, seen.placed, 'the bar did not move when the pointer came onto it');
  assert.deepStrictEqual(seen.off, seen.placed, 'nor when it left');
};

try {
  await c.check("a screen's bar stays where it is when the pointer comes onto it and leaves", async () => {
    const seen = await pointedAt(() => page.evaluate(() => window.__fenmyr.selectOnly(['S'])));
    const dock = await page.evaluate(() => {
      const p = document.getElementById('piecePick');
      return p && !p.hidden ? p.dataset.dock : 'closed';
    });
    assert.ok(dock === 'left' || dock === 'right', `the Pieces picker is docked beside the screen (${dock})`);
    stays(seen);
  });

  for (const [id, what] of [
    ['p', 'a piece on the screen'],
    ['q', 'a piece beside the screen'],
    ['n', 'a note'],
  ] as const)
    await c.check(`${what}'s bar stays where it is when the pointer comes onto it and leaves`, async () => {
      stays(await pointedAt(() => page.evaluate(id => window.__fenmyr.selectOnly([id]), id)));
    });

  await c.check("a wire's bar stays where it is when the pointer comes onto it and leaves", async () => {
    stays(await pointedAt(() => page.evaluate(() => window.__fenmyr.selectWire('w1'))));
  });

  await page.keyboard.press('Escape');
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
    await page.mouse.move(1, 450);
    await quiet(page);
    const after = await barBox();
    assert.notDeepStrictEqual(after, before, 'the bar moved to the straight wire');
  });
} finally {
  await l.close();
}
c.done();
