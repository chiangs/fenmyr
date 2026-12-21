// A board renamed by a double-click in the list keeps the name typed, when the list is drawn again around the double-click.
// The list redraws after a board's name is written, and on a busy machine that can land in the middle of a rename: a
// redraw whose list was still loading when the rename opened replaced the box being typed in, and a redraw between the
// two clicks left the first click's open waiting, which opened the board again and took the keyboard from the box. Each
// check makes its redraw land there for certain: the board list comes back late, or the list is drawn between the clicks.
import fs from 'node:fs';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype, showBoards } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-rename-redraw-');
const note = { id: 'n1', type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'A note' };
const l = await launch({ boards: [{ id: 'plain', name: 'Plain', cards: [note], links: [], tray: [] }], open: 'plain' });
const { page } = l;
const c = checks();

const row = '.board-row.on > span';
const settled = async (p: Page) => {
  await quiet(p, { motion: false });
  await p.waitForFunction(() => window.__fenmyr.pendingCalls() === 0);
};
const typeName = async (name: string) => {
  await page.keyboard.press('Control+a');
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await eventually(() => page.evaluate(() => window.__fenmyr.curBoard()?.name), name, {
    label: 'the open board’s name',
  });
};

try {
  await openPrototype(page, repo);
  await page.waitForFunction(() => window.__fenmyr?.curBoard()?.id === 'pb');
  await settled(page);
  await showBoards(page);

  await c.check('a redraw whose list was loading as the rename opened leaves the box alone', async () => {
    await page.evaluate(() => {
      const list = window.Fenmyr.list;
      window.Fenmyr.list = () =>
        // sleeps on purpose: a busy host answers the board list late, once, so the redraw is still loading as the box opens
        new Promise(r => setTimeout(r, 300)).then(() => {
          window.Fenmyr.list = list;
          return list();
        });
      void window.__fenmyr.refreshBoards();
    });
    await page.dblclick(row);
    // the list has come back, and with the old code taken the box with it
    await settled(page);
    await typeName('Basket');
  });

  await c.check('a redraw between the two clicks of a double-click does not open the board again', async () => {
    const box = await page.locator(row).boundingBox();
    if (!box) throw new Error('the open board has no row in the list');
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.click(x, y);
    await page.evaluate(() => window.__fenmyr.refreshBoards());
    await page.mouse.click(x, y, { clickCount: 2 });
    // past the wait that tells a click from a double-click, and the open it would have started
    await settled(page);
    await typeName('Basket two');
  });

  c.done();
  console.log('RENAME REDRAW OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
