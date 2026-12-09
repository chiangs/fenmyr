// Typing in a note's title changes that note's row in Layers and no other: the list swaps the one row, so a key does not
// rewrite and restyle every row of a big board (#596). A card added or deleted still rebuilds the list.
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, rect, still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

declare global {
  interface Window {
    __kept?: WeakSet<Element>;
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

    let words = `Title ${TARGET}`;
    await shows(TARGET, words);
    for (const ch of TYPED) {
      await page.keyboard.type(ch);
      words += ch;
      await shows(TARGET, words);
    }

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

  c.done();
  console.log('layersTyping: ok');
} finally {
  await l.close();
}
