// The height grips' bulge goes through the motion helper (src/web/ui/motion.ts): with motion off in Settings or in the
// system it jumps to its end at once, and with the tests' lag (data-motion-delay on <html>) it starts late like CSS does.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';

const note = { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'A card' };
const l = await launch({ boards: [{ id: 'plain', name: 'Plain', cards: [note], links: [], tray: [] }], open: 'plain' });
const { page } = l;
const GRIP = '.rz-grip';
const shape = () => page.evaluate(sel => document.querySelector(`${sel} path`)?.getAttribute('d') ?? '', GRIP);
const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
// the spring is still ringing while its shape changes, so the shape is read once it has held for a second of frames
const settledShape = async () => {
  let last = '';
  let same = 0;
  while (same < 30) {
    await frame();
    const d = await shape();
    same = d === last ? same + 1 : 0;
    last = d;
  }
  return last;
};
const hover = async () => {
  const b = await rect(page, GRIP);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
};
const leave = () => page.mouse.move(5, 5);

try {
  await still(page);
  const restD = await settledShape();
  await hover();
  const hotD = await settledShape();
  assert.notStrictEqual(hotD, restD, 'hovering a grip changes its shape');
  await leave();
  assert.strictEqual(await settledShape(), restD, 'leaving it brings the shape back');

  // Settings' motion switch
  await page.evaluate(() => document.body.classList.add('calm'));
  await hover();
  await page.waitForFunction(() => new Promise(r => requestAnimationFrame(r)));
  assert.strictEqual(await shape(), hotD, 'with motion off in Settings the grip jumps to its hot shape');
  await leave();
  await page.waitForFunction(() => new Promise(r => requestAnimationFrame(r)));
  assert.strictEqual(await shape(), restD, 'and back to rest');
  await page.evaluate(() => document.body.classList.remove('calm'));

  // the system's switch
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await hover();
  await page.waitForFunction(() => new Promise(r => requestAnimationFrame(r)));
  assert.strictEqual(await shape(), hotD, 'with reduced motion the grip jumps to its hot shape');
  await leave();
  await page.waitForFunction(() => new Promise(r => requestAnimationFrame(r)));
  assert.strictEqual(await shape(), restD, 'and back to rest');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // the lag run: the first frame waits, as a CSS transition's delay does
  await page.evaluate(() => {
    document.documentElement.dataset.motionDelay = '300';
  });
  await hover();
  // sleeps on purpose: the test is that nothing moves for the first half of the 300 ms delay
  await page.waitForTimeout(150);
  assert.strictEqual(
    await shape(),
    restD,
    'with a motion delay the grip has not started 150 ms after the pointer came',
  );
  await page.waitForFunction(
    ([sel, want]) => document.querySelector(`${sel} path`)?.getAttribute('d') === want,
    [GRIP, hotD],
    { timeout: 5000 },
  );
  assert.strictEqual(await settledShape(), hotD, 'and then it settles at the hot shape');
  console.log('motionHelper ok');
} finally {
  await l.close();
}
