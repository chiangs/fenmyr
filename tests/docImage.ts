// The doc editor's button for an inline image is called an image, as the toolbar, Layers and the bar call the card (#549),
// where it said "Add a picture": on the toolbar itself, and in the More menu when the toolbar is too narrow to hold it.
// "Body" and "Caption" in its Text style menu are paragraph styles, not card parts, so they keep their names.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const page1 = board('b1', {
  v: BOARD_FORMAT,
  name: 'Docs',
  cards: [card('d1', 'doc', { x: 120, y: 120, w: 240, h: 52, title: 'Plan', body: 'Words' })],
  wires: [],
  tray: [],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [page1], open: 'b1' });
const { page } = l;
try {
  await still(page);
  await page.locator('.card.doc').first().dblclick();
  await page.waitForSelector('.dv-prose');
  await still(page);

  const button = await page.evaluate(() => {
    const b = document.querySelector('#dvTools [data-c="image"]');
    return { title: b?.getAttribute('data-tip'), aria: b?.getAttribute('aria-label') };
  });
  assert.deepStrictEqual(
    button,
    { title: 'Add an image', aria: 'Add an image' },
    'the toolbar button for an inline image says image, not picture',
  );

  // folded away, as a narrow window does it, it is in the More menu under the same name
  await page.evaluate(() => {
    const b = document.querySelector<HTMLElement>('#dvTools [data-c="image"]');
    if (b) b.hidden = true;
  });
  await page.click('#dvTools [data-pop="more"]');
  await page.waitForSelector('#dvPop [data-c2="image"]');
  const folded = await page.evaluate(() =>
    document.querySelector('#dvPop [data-c2="image"]')?.getAttribute('data-tip'),
  );
  assert.strictEqual(folded, 'Add an image', 'and so is its entry in the More menu');

  // the paragraph styles are named for styles
  await page.click('#dvTools [data-pop="style"]');
  await page.waitForSelector('#dvPop .dp-st');
  const styles = await page.evaluate(() => [...document.querySelectorAll('#dvPop .dp-st')].map(b => b.textContent));
  assert.ok(styles.includes('Body') && styles.includes('Caption'), `Body and Caption stay style names (${styles})`);
  assert.strictEqual(l.errors.length, 0, `no page errors: ${l.errors.join('; ')}`);
} finally {
  await l.close();
}
console.log('DOC IMAGE OK');
