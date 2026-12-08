// still() waits for script motion as well as CSS: Myra's hop, the view's glide and a spring all move something a test
// would press or read, and document.getAnimations() cannot see any of them. Each check ends on a state only the end of
// the motion leaves, so a still() that returned a few frames early fails it.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

// Settings' motion switch is on: the springs are skipped with it off, as they are in most tests
const l = await launch({ settings: { motion: true } });
const { page } = l;
const c = checks({
  after: async () => {
    await page.evaluate(() => {
      if (document.getElementById('myra')?.classList.contains('chat')) document.getElementById('mcClose')?.click();
    });
    await still(page);
  },
});

const scripts = (p: Page) => p.evaluate(() => window.__fenmyr.scriptMoving());
// the motion has been seen to start, and has ended
const ran = async (name: string) => {
  await page.waitForFunction(n => window.__fenmyr.scriptMoving().includes(n), name);
  await page.waitForFunction(() => window.__fenmyr.scriptMoving().length === 0);
};

try {
  await c.check('a window left alone runs no script motion, so still() has nothing to wait for for ever', async () => {
    const seen = await page.evaluate(
      () =>
        new Promise<string[][]>(done => {
          const frames: string[][] = [];
          const sample = () => {
            frames.push(window.__fenmyr.scriptMoving());
            if (frames.length < 60) requestAnimationFrame(sample);
            else done(frames);
          };
          requestAnimationFrame(sample);
        }),
    );
    assert.deepStrictEqual(
      seen.filter(names => names.length),
      [],
      'nothing is moving by script in any of 60 frames',
    );
  });

  await c.check('still() waits for her hop into the chat’s header and out again', async () => {
    const slot = () =>
      page.evaluate(() => {
        const s = document.getElementById('gooSlot'),
          p = document.getElementById('mcPerch');
        if (!s || !p) throw new Error('her slot or the header’s spot is missing');
        const a = s.getBoundingClientRect(),
          b = p.getBoundingClientRect();
        return { transform: s.style.transform, dx: a.left - b.left, dy: a.top - b.top };
      });
    const home = await slot();
    // not page.click, which waits for her box to stop wobbling
    await page.evaluate(() => document.getElementById('mPill')?.click());
    await still(page);
    const up = await slot();
    assert.ok(
      /^translate\([^)]*\)$/.test(up.transform) && Math.abs(up.dx) < 3 && Math.abs(up.dy) < 4,
      `she has landed on the perch, with no squash left: ${JSON.stringify(up)}`,
    );
    assert.deepStrictEqual(await scripts(page), [], 'and nothing is left moving');
    await page.evaluate(() => document.getElementById('mcClose')?.click());
    await still(page);
    const back = await slot();
    assert.ok(
      (back.transform === '' || back.transform === 'translate(0px, 0px)') &&
        Math.abs(back.dx - home.dx) < 2 &&
        Math.abs(back.dy - home.dy) < 2,
      `she is home again: ${JSON.stringify(back)}`,
    );
  });

  await c.check('still() waits for the view to finish gliding to a new zoom', async () => {
    const view = () =>
      page.evaluate(() => ({
        gliding: !!document.getElementById('stage')?.classList.contains('moving'),
        z: window.__fenmyr.view.z,
      }));
    const before = await view();
    await page.keyboard.press('Control+=');
    await still(page);
    const after = await view();
    assert.strictEqual(after.gliding, false, 'the glide is over');
    assert.ok(after.z > before.z, `and the view is at its new zoom: ${before.z} then ${after.z}`);
    const again = await view();
    assert.strictEqual(again.z, after.z, 'which it keeps');
  });

  await c.check('still() waits for a spring: the height grip’s bulge settles on its hot shape', async () => {
    const GRIP = '.rz-grip:not([hidden])';
    const shape = () =>
      page.evaluate(sel => {
        const grips = [...document.querySelectorAll(sel)].filter(g => g instanceof HTMLElement && g.checkVisibility());
        return grips[0]?.querySelector('path')?.getAttribute('d') ?? null;
      }, GRIP);
    const centre = await page.evaluate(sel => {
      const g = [...document.querySelectorAll(sel)].find(e => e instanceof HTMLElement && e.checkVisibility());
      const r = g?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    }, GRIP);
    assert.ok(centre, 'a height grip is on the page');
    // one run from rest to hot, waited out by the spring's own end, to learn the shapes it ends on
    await page.mouse.move(centre.x, centre.y);
    await ran('a panel grip');
    const hot = await shape();
    await page.mouse.move(2, 2);
    await ran('a panel grip');
    const rest = await shape();
    assert.notStrictEqual(hot, rest, 'the bulge differs between hover and rest');
    // and again, waited out by still() alone
    await page.mouse.move(centre.x, centre.y);
    await still(page);
    assert.strictEqual(await shape(), hot, 'still() returned with the grip on its hot shape');
    await page.mouse.move(2, 2);
    await still(page);
    assert.strictEqual(await shape(), rest, 'and again on its rest shape');
  });

  c.done();
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('stillScript: ok');
} finally {
  await l.close();
}
