// Typing in a note's title changes that note's row in Layers and no other, and only once typing pauses: a key does not
// rewrite the list, and the one row that changed is swapped when the keys stop, not every row restyled (#596). A card
// added or deleted still rebuilds the list, and an empty board's message is written once, not on every redraw.
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, rect, still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

declare global {
  interface Window {
    __kept?: WeakSet<Element>;
    __typed?: { keys: number[]; redraws: number[] };
  }
}

const IDS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'];
const note = (id: string, i: number) =>
  card(id, 'note', {
    x: (i % 3) * 300,
    y: Math.floor(i / 3) * 220,
    w: 260,
    h: 180,
    r: 0,
    color: 'white',
    title: `Title ${id}`,
    body: 'some words',
  });
const l = await launch({
  boards: [board('b1', { v: BOARD_FORMAT, name: 'Lt', cards: IDS.map(note), view: { x: 340, y: 120, z: 1 } })],
  open: 'b1',
});
const { page } = l;
const c = checks();

const TYPED = 'abcde';
// the pause the list waits for after a key (TYPING_PAUSE in src/web/panels/layers.ts), less what a timer may fire early
const PAUSED = 250;
const TARGET = 'n2';
const row = (id: string) => `#layers > .ly[data-key="${id}"]`;
const rowsNow = () =>
  page.evaluate(() => [...document.querySelectorAll('#layers > .ly')].map(e => e.getAttribute('data-key')));
// the rows of the list that are the very elements that were marked, by key
const kept = () =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('#layers > .ly')].map(e => [
        e.getAttribute('data-key') ?? '',
        !!window.__kept?.has(e),
      ]),
    ),
  );
const shows = (id: string, words: string) =>
  page.waitForFunction(
    ({ id, words }) => document.querySelector(`#layers > .ly[data-key="${id}"] .ly-n`)?.textContent === words,
    { id, words },
  );

try {
  await c.check('typing in a title swaps that note’s row and leaves every other row alone', async () => {
    await still(page);
    const before = await rowsNow();
    if (before.length < 5) throw new Error(`Layers lists ${before.length} rows, not the board's ${IDS.length} notes`);
    const open = await page.evaluate(() => document.getElementById('layers')?.checkVisibility() ?? false);
    if (!open) throw new Error('the Layers list is not showing');

    const title = await rect(page, `#cards [data-id="${TARGET}"] .note-title`);
    await page.mouse.dblclick(title.x + title.width / 2, title.y + title.height / 2);
    await page.waitForFunction(id => window.__fenmyr.editing === id, TARGET);
    await page.keyboard.press('End');
    await quiet(page);
    // marked once the edit has begun, so the row that the click selected has already been redrawn
    await page.evaluate(() => {
      window.__kept = new WeakSet(document.querySelectorAll('#layers > .ly'));
    });

    // Whether the list redrew while keys were still coming is read from the page's own clock, not from how fast the test
    // types: each key and each change to the list is stamped, and a change is allowed only when the last key before it is
    // old enough. A slow machine that stalls between two keys then can't fail the check, and a list that redraws on a
    // key, a frame after it, does.
    await page.evaluate(() => {
      const log: { keys: number[]; redraws: number[] } = { keys: [], redraws: [] };
      window.__typed = log;
      addEventListener('keydown', () => log.keys.push(performance.now()), true);
      const list = document.getElementById('layers');
      if (list)
        new MutationObserver(() => log.redraws.push(performance.now())).observe(list, {
          childList: true,
          subtree: true,
          characterData: true,
        });
    });

    const words = `Title ${TARGET}${TYPED}`;
    await page.keyboard.type(TYPED);
    await shows(TARGET, words);

    const log = await page.evaluate(() => window.__typed);
    if (!log?.redraws.length) throw new Error('the list did not redraw once typing paused');
    const early = log.redraws.filter(at => {
      const last = log.keys.filter(k => k <= at).pop();
      return last !== undefined && at - last < PAUSED;
    });
    if (early.length) throw new Error(`the list redrew ${early.length} time(s) within ${PAUSED} ms of a key`);

    const after = await kept();
    const redrawn = Object.entries(after)
      .filter(([key, same]) => key !== TARGET && !same)
      .map(([key]) => key);
    if (redrawn.length) throw new Error(`typing redrew the rows of ${redrawn.join(', ')}`);
    if (after[TARGET] !== false) throw new Error('the typed row was not swapped for a new one');
    const now = await rowsNow();
    if (now.join() !== before.join()) throw new Error(`the rows are ${now.join()}, not ${before.join()}`);
    await page.keyboard.press('Escape');
    await quiet(page);
  });

  await c.check('a card added or deleted rebuilds the list and shows the change', async () => {
    const before = await rowsNow();
    await page.evaluate(() => {
      window.__kept = new WeakSet(document.querySelectorAll('#layers > .ly'));
    });
    const fresh = await page.evaluate(() => window.__fenmyr.newNote());
    await page.waitForSelector(row(fresh));
    const added = await rowsNow();
    if (added.length !== before.length + 1) throw new Error(`${added.length} rows after adding, from ${before.length}`);
    const stale = Object.entries(await kept()).filter(([key, same]) => key !== fresh && same);
    if (stale.length) throw new Error(`adding a card left the old rows of ${stale.map(([key]) => key).join(', ')}`);
    await page.keyboard.press('Escape');
    await quiet(page);

    // whether the new note outlives its edit does not matter here: what is left is what deleting one is measured from
    const left = await rowsNow();
    await page.evaluate(() => {
      window.__fenmyr.selectOnly(['n4']);
    });
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => !document.querySelector('#layers > .ly[data-key="n4"]'));
    const gone = await rowsNow();
    const want = left.filter(key => key !== 'n4');
    if (gone.join() !== want.join())
      throw new Error(`the rows are ${gone.join()} after deleting n4, not ${want.join()}`);
  });

  await c.check('an empty board’s message is drawn once and left alone', async () => {
    const all = await rowsNow();
    await page.evaluate(ids => {
      window.__fenmyr.selectOnly(ids.filter(id => id !== null));
    }, all);
    await page.keyboard.press('Delete');
    await page.waitForSelector('#layers > .ly-empty');
    await quiet(page);
    await page.evaluate(() => {
      window.__kept = new WeakSet(document.querySelectorAll('#layers > .ly-empty'));
    });
    // each of these asks for the list again, and none of them changes it
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => {
        window.__fenmyr.selectOnly([]);
      });
      await quiet(page);
    }
    const same = await page.evaluate(() => {
      const kids = [...document.querySelectorAll('#layers > *')];
      return kids.length === 1 && kids.every(e => window.__kept?.has(e));
    });
    if (!same) throw new Error('the empty board’s message was written again');
  });

  c.done();
  console.log('layersTyping: ok');
} finally {
  await l.close();
}
