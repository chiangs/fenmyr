// Home's cards and what stands beside them: pointing at a card moves no other, a linked project has the repo sign after
// its name, the open board's widgets are out of sight, and an idea captured there still says where it went.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { repo } = freshRepo('fenmyr-home-cards-');
const note = (id: string) => ({ id, type: 'note', x: 40, y: 40, w: 220, h: 160, body: id, color: 'peach' });
const board = (id: string, name: string, tray: string[]) => ({
  id,
  name,
  folder: 'f1',
  cards: [note(`${id}-n`)],
  wires: [],
  tray: tray.map(note),
});
const l = await launch({
  boards: [board('a', 'Plan', ['t1']), board('b', 'Trips', ['t2', 't3', 't4'])],
  open: 'a',
  settings: { ai: false },
});
const { page } = l;
const c = checks();

await page.evaluate(async repo => {
  const project = (id: string, name: string) => ({ id, name, open: true });
  await window.Fenmyr.saveFolders({
    projects: [
      { ...project('p1', 'Acme'), repo: { path: repo } },
      ...['Garden', 'Lioness', 'Personal', 'Finance', 'Attic'].map((name, i) => project(`p${i + 2}`, name)),
    ],
    folders: [
      { id: 'f1', name: 'Planning', project: 'p1', open: true },
      { id: 'f2', name: 'Work', project: 'p1', open: true },
    ],
    order: {},
  });
  await window.__fenmyr.refreshBoards();
}, repo);

const home = async (at: string) => {
  await page.evaluate(async at => {
    window.__fenmyr.openHome(at);
    await window.__fenmyr.refreshBoards();
  }, at);
  await page.mouse.move(700, 5);
  await still(page);
};
// where the layout puts each card, which the lift and the tilt of the card under the pointer don't change
const places = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#homeGrid .tile')].map(t => [
      t.offsetLeft,
      t.offsetTop,
      t.offsetWidth,
      t.offsetHeight,
    ]),
  );
const tile = (name: string) => page.locator('#homeGrid .tile', { hasText: name });
const inSight = () =>
  page.evaluate(() =>
    ['#tools', '#tray', '[data-box="boards"]', '[data-box="layers"]', '[data-box="colors"]', '[data-box="zoom"]']
      .concat('#mPill')
      .filter(sel => document.querySelector(sel)?.checkVisibility()),
  );
const says = () => page.evaluate(() => document.getElementById('mSay')?.textContent ?? '');
const capture = async (words: string) => {
  await page.keyboard.press('Control+k');
  await page.locator('#capture.on').waitFor();
  await page.fill('#capInput', words);
  await page.keyboard.press('Enter');
};

for (const [at, name] of [
  ['all', 'Acme'],
  ['project:p1', 'Planning'],
  ['folder:f1', 'Trips'],
] as const)
  await c.check(`pointing at a card moves nothing on Home at ${at}`, async () => {
    await home(at);
    const before = await places();
    await tile(name).hover();
    await tile(name).locator('[data-a="ren"]').waitFor({ state: 'visible' });
    await still(page);
    assert.deepEqual(await places(), before);
  });

await c.check('only a linked project has the repo sign, right after its name', async () => {
  await home('all');
  assert.deepEqual(await page.locator('#homeGrid .tile:has(.tile-repo) b').allTextContents(), ['Acme']);
  assert.equal(
    await tile('Acme').locator('.tile-repo').getAttribute('data-tip'),
    `Linked to the repo ${repo.split('/').pop()}`,
  );
  const gap = await tile('Acme').evaluate(t => {
    const name = t.querySelector('b')?.getBoundingClientRect(),
      sign = t.querySelector('.tile-repo')?.getBoundingClientRect();
    return name && sign ? sign.left - name.right : Number.NaN;
  });
  assert(gap >= 0 && gap < 12, `the sign is ${gap} px after the name`);
});

await c.check('a press on the sign opens the project, as anywhere else on its card', async () => {
  await tile('Acme').locator('.tile-repo').click();
  await page.waitForFunction(() => document.getElementById('homeTitle')?.textContent === 'Acme');
});

await c.check('Home shows the Boards panel and Myra, and the board gets its widgets back', async () => {
  await page.evaluate(() => window.__fenmyr.openBoard('a'));
  await page.click('#homeClose');
  await still(page);
  const onBoard = await inSight();
  assert.equal(onBoard.length, 7, onBoard.join());
  for (const at of ['all', 'project:p1', 'folder:f1']) {
    await home(at);
    assert.deepEqual(await inSight(), ['[data-box="boards"]', '#mPill'], at);
  }
  await page.click('#homeClose');
  await still(page);
  assert.deepEqual(await inSight(), onBoard);
});

await c.check('an idea captured on Home says it went to Unsorted', async () => {
  await home('all');
  await capture('Try the other hook');
  await page.waitForFunction(() => /Saved to Unsorted/.test(document.getElementById('mSay')?.textContent ?? ''));
  assert.equal(await page.locator('#mBubble.on button', { hasText: 'Show Unsorted' }).count(), 0);
});

await c.check('a board opened from Home with more in Unsorted says nothing landed there', async () => {
  await page.evaluate(() => {
    const el = document.getElementById('mSay');
    if (el) el.textContent = '';
  });
  await home('folder:f1');
  await tile('Trips').click();
  await page.waitForFunction(() => window.__fenmyr.board.id === 'b' && !document.querySelector('.stage.at-home'));
  await still(page);
  assert.equal(await page.locator('#trayCount').textContent(), '3');
  assert.equal(await says(), '');
});

await l.close();
c.done();
