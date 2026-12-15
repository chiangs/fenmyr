// With motion off, in Settings or in the system, the view jumps where a glide would take it: fitting the board from
// the zoom menu, and picking a layer whose card is off screen (#649). With motion on, a glide gives way to a pinch.

import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const near = { id: 'near', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'Near' };
const far = { id: 'far', type: 'note', x: 4000, y: 3000, w: 220, h: 120, body: 'Far' };
const board = { id: 'b', name: 'Glide', cards: [near, far], links: [], tray: [], view: { x: 0, y: 0, z: 1 } };
const l = await launch({ boards: [board], open: 'b' });
const { page } = l;
const c = checks({ progress: true });

const view = () => page.evaluate(() => ({ ...window.__fenmyr.view }));
const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => r(null))));
const home = () =>
  page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
    window.__fenmyr.applyView();
  });
const same = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.z - b.z) < 0.0001;

// the view one frame after `act`, then where it came to rest
async function jumpOf(act: () => Promise<void>) {
  await home();
  await still(page);
  const before = await view();
  await act();
  await frame();
  const next = await view();
  await still(page);
  return { before, next, end: await view() };
}

const fit = async () => {
  await page.click('#zoom');
  await page.locator('#rowMenu').getByText('Zoom to fit').click();
};
const pickFar = () => page.click('#layers > .ly[data-key="far"]');

const modes: [string, () => Promise<void>, () => Promise<void>][] = [
  [
    'with motion off in Settings',
    () => page.evaluate(() => document.body.classList.add('calm')),
    () => page.evaluate(() => document.body.classList.remove('calm')),
  ],
  [
    'with reduced motion in the system',
    () => page.emulateMedia({ reducedMotion: 'reduce' }),
    () => page.emulateMedia({ reducedMotion: 'no-preference' }),
  ],
];

try {
  await still(page);
  for (const [mode, on, off] of modes) {
    await on();
    for (const [what, act] of [
      ['fitting the board from the zoom menu', fit],
      ['picking an off-screen layer', pickFar],
    ] as const) {
      await c.check(`${mode}, ${what} jumps there in one frame`, async () => {
        const { before, next, end } = await jumpOf(act);
        if (same(before, end)) throw new Error(`the view did not move: ${JSON.stringify(end)}`);
        if (!same(next, end))
          throw new Error(`a frame in, the view was ${JSON.stringify(next)}, on its way to ${JSON.stringify(end)}`);
      });
    }
    await off();
  }
  await c.check('with motion on, fitting still glides', async () => {
    const { next, end } = await jumpOf(fit);
    if (same(next, end)) throw new Error('the view was already at its goal a frame in');
  });
  await c.check('with motion on, a pinch during a glide is kept', async () => {
    await home();
    await still(page);
    await fit();
    await frame();
    const pinched = await page.evaluate(() => {
      document.getElementById('stage')?.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -4,
          ctrlKey: true,
          clientX: 700,
          clientY: 400,
          bubbles: true,
          cancelable: true,
        }),
      );
      return { ...window.__fenmyr.view };
    });
    await still(page);
    const end = await view();
    if (!same(pinched, end))
      throw new Error(
        `the pinch left the view at ${JSON.stringify(pinched)}, and the glide took it to ${JSON.stringify(end)}`,
      );
  });
  c.done();
} finally {
  await l.close();
}
