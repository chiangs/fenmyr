// The tag suggestions of the note being typed in stay open when the note typed in before is let go of. Letting go of a
// note waits 120 ms before it closes its suggestions, and the one pop they share belongs to whichever note shows it, so
// a note started within that time and typed "#b" in had its pop closed under it, and Enter made a new line instead of
// picking #bug (the tags check of the cards smoke test failed that way once in CI, when a stalled page ran the late
// timer after the keystrokes).
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const board = {
  id: 'tp',
  name: 'Tag pop',
  cards: [
    { id: 'old', type: 'note', x: -400, y: 0, w: 240, h: 160, r: 0, title: 'Old', body: 'Fix it', tags: ['bug'] },
  ],
  tags: ['bug'],
  links: [],
  tray: [],
  view: { x: 700, y: 400, z: 1 },
};
const l = await launch({ boards: [board], open: 'tp' });
const { page } = l;

try {
  await still(page);
  const first = await page.evaluate(() => window.__fenmyr.newNote(-100, 300));
  await page.waitForFunction(id => window.__fenmyr.editing === id, first);
  await page.keyboard.type('One', { delay: 15 });
  // Esc lets go of it, and its 120 ms timer starts
  await page.keyboard.press('Escape');
  const second = await page.evaluate(() => window.__fenmyr.newNote(150, 300));
  await page.waitForFunction(id => window.__fenmyr.editing === id, second);
  await page.keyboard.type('Two #b');
  const listed = () =>
    page.evaluate(() => [...document.querySelectorAll('#tagPop.on button')].map(b => b.textContent ?? ''));
  assert.ok((await listed()).includes('#bug'), 'typing #b in the second note lists #bug');
  // The first note's timer is due 120 ms after Esc, and this one 200 ms after it was set, which is after, and timers
  // run in the order they are due, so the first one has run when this one has.
  // sleeps on purpose: it is the late timer of the first note that this waits out
  await page.evaluate(() => new Promise(done => setTimeout(done, 200)));
  const pop = await listed();
  assert.ok(pop.includes('#bug'), `the second note's suggestions still list #bug after the first note's timer: ${pop}`);
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => document.querySelectorAll(`[data-id="${id}"] .ntags i`).length === 1, second);
  const tags = await page.evaluate(() => window.__fenmyr.curBoard()?.cards.find(c => c.id === window.__fenmyr.editing));
  assert.deepStrictEqual(tags && 'tags' in tags ? tags.tags : null, ['bug'], 'Enter picked #bug for the second note');
  console.log('tagPopStale: ok');
} finally {
  await l.close();
}
