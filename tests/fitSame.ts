// Fitting a board to the view it already has moves nothing, so it starts no glide: no transition on the board and no
// "moving" state, which would hold the page unsettled for half a second (#1330). A fit to another view still glides.

import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const a = { id: 'a', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'One' };
const b = { id: 'b', type: 'note', x: 900, y: 500, w: 220, h: 120, body: 'Two' };
const board = { id: 'b', name: 'Fit', cards: [a, b], links: [], tray: [], view: { x: 0, y: 0, z: 1 } };
const l = await launch({ boards: [board], open: 'b' });
const { page } = l;
const c = checks();

type View = { x: number; y: number; z: number };
const view = () => page.evaluate(() => ({ ...window.__fenmyr.view }));
const same = (p: View, q: View) =>
  Math.abs(p.x - q.x) < 0.01 && Math.abs(p.y - q.y) < 0.01 && Math.abs(p.z - q.z) < 0.0001;
// the board one frame after Fit is pressed, before any glide could have ended
const afterFit = async () => {
  await page.keyboard.press('0');
  return page.evaluate(
    () =>
      new Promise<{ transition: string; moving: boolean }>(done =>
        requestAnimationFrame(() =>
          done({
            transition: document.getElementById('world')?.style.transition ?? '',
            moving: document.getElementById('stage')?.classList.contains('moving') ?? false,
          }),
        ),
      ),
  );
};

await still(page);
await page.keyboard.press('0');
await still(page);
const fitted = await view();

await c.check('the first fit moved the view', async () => {
  assert.ok(!same(fitted, { x: 0, y: 0, z: 1 }), JSON.stringify(fitted));
});

await c.check('a fit to the view the board has starts no glide', async () => {
  const seen = await afterFit();
  assert.deepStrictEqual(seen, { transition: '', moving: false });
  assert.ok(same(await view(), fitted), 'and the view stays');
});

await c.check('a fit to another view still glides, and comes to rest on the fitted view', async () => {
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
    window.__fenmyr.applyView();
  });
  await still(page);
  const seen = await afterFit();
  assert.notStrictEqual(seen.transition, '', 'the board has its glide');
  assert.ok(seen.moving, 'and counts as moving');
  await still(page);
  assert.ok(same(await view(), fitted), JSON.stringify(await view()));
});

await l.close();
c.done();
