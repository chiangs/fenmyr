// Escape in Myra's chat closes it and gives the cursor back to what had it before the chat opened: the board when M opened it,
// so her box is not ringed though nobody went to it, and her box when it was reached with Tab and opened with Enter.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'an idea' };
const board = { id: 'b', name: 'B', cards: [note], links: [], view: { x: 300, y: 200, z: 1 } };

// the chat open, settled, with the cursor in her box, where opening it puts it (a run with --lag holds the chat hidden for a
// moment, so it can't take it then); what had the cursor before is noted as the chat opens, so placing it here changes nothing
const opened = async (page: Page) => {
  await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
  await still(page);
  await page.focus('#mcInput');
};
const closeWithEscape = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('myra')?.classList.contains('chat'));
  await still(page);
};
const where = (page: Page) =>
  page.evaluate(() => ({
    at: document.activeElement === document.body ? 'board' : (document.activeElement?.id ?? '?'),
    ringed: !!document.querySelector('#mPill:focus-visible'),
  }));

const c = checks();
const l = await launch({ boards: [board], open: 'b' });
const { page } = l;
try {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.keyboard.press('m');
  await opened(page);
  await closeWithEscape(page);
  const fromBoard = await where(page);
  await c.check(
    'opened with M from the board, Escape gives the cursor back to the board, with no ring on her box',
    () => {
      assert.deepStrictEqual(fromBoard, { at: 'board', ringed: false });
    },
  );

  await page.focus('#mPill');
  await page.keyboard.press('Enter');
  await opened(page);
  await closeWithEscape(page);
  const fromBox = await where(page);
  await c.check('opened from her box with the keyboard, Escape gives the cursor back to her box, ringed', () => {
    assert.deepStrictEqual(fromBox, { at: 'mPill', ringed: true });
  });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
c.done();
