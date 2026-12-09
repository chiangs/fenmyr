// The board heading knows a card is under it on a machine that draws few frames. Its check runs from the frame loop in
// src/web/ui/away.ts, which runs for half a second after a change, and a check that came every eighth frame never ran
// in a half second of four frames, so the heading stayed bare over a card until the next change. Each frame here takes
// 250 ms, as on a busy runner, and the view moves under the heading and away again, once at each step of the loop's count.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const FRAME_MS = 250;
const PANS = 8;

const note = { id: 'n', type: 'note', x: 0, y: 300, w: 400, h: 200, r: 0, color: 'butter', text: 'A note' },
  board = { id: 'b', name: 'Roadmap', cards: [note], links: [], tray: [] };

const l = await launch({ boards: [board], open: 'b' });
const { page } = l;
try {
  await still(page);
  await page.evaluate(ms => {
    const spin = () => {
      const t = performance.now();
      while (performance.now() - t < ms) {}
      requestAnimationFrame(spin);
    };
    requestAnimationFrame(spin);
  }, FRAME_MS);

  const missed: string[] = [];
  for (let i = 0; i < PANS; i++) {
    for (const [y, covered] of [
      [-270, true],
      [0, false],
    ] as const) {
      await page.evaluate(to => {
        const v = window.__fenmyr.view;
        v.x = 300;
        v.y = to;
        v.z = 1;
        window.__fenmyr.applyView(0);
      }, y);
      // the state arrives in about 1.5 s at this frame rate, and without the fix it never does: the loop stops and nothing
      // checks again until the next change
      const ok = await page
        .waitForSelector(covered ? '.top.covered' : '.top:not(.covered)', { timeout: 6000 })
        .then(() => true)
        .catch(() => false);
      if (!ok) missed.push(`pan ${i + 1} ${covered ? 'under' : 'away from'} the note`);
    }
  }
  assert.deepStrictEqual(missed, [], 'the heading follows every pan, however slowly the frames come');
  assert.deepStrictEqual(l.errors, []);
  console.log('TITLE COVER SLOW OK');
} finally {
  await l.close();
}
