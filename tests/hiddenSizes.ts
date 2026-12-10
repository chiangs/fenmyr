// A card with no box (hidden with the eye in Layers) keeps the size it has. Laying out a collection and fitting a voice memo
// both read the card's element, which reads 0 high when the card isn't drawn, and used to save that as the card's height.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { silentWav } from './support/silentWav.ts';
import { board, card } from './support/zipKit.ts';

const words = Array.from({ length: 24 }, (_, i) => `word${i}`).join(' ');
const note = (id: string, body: string, x = 0) => card(id, 'note', { x, w: 260, h: 120, r: 0, color: 'white', body });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Zq',
  cards: [
    card('co', 'collection', {
      x: 0,
      y: 0,
      w: 288,
      h: 400,
      r: 0,
      name: 'Zqcollection',
      kids: ['n1', 'k1', 'n2'],
      cols: 1,
    }),
    note('n1', words),
    card('k1', 'checklist', { w: 260, h: 120, r: 0, items: [{ t: words }, { t: 'second item' }, { t: 'third item' }] }),
    note('n2', 'short'),
    note('out', 'outside', 400),
    card('vm', 'voiceMemo', {
      x: 700,
      y: 0,
      w: 290,
      h: 150,
      r: 0,
      title: 'Zqmemo',
      src: silentWav(800),
      dur: 3,
      transcript: words,
    }),
  ],
  view: { x: 60, y: 40, z: 0.8 },
});
const l = await launch({ boards: [onPage], open: 'b1' });
const { page } = l;
const c = checks();

// where the cards inside the collection sit, and how tall they and the collection are
const sizes = () =>
  page.evaluate(() => {
    const cards = window.__fenmyr.board.cards;
    return Object.fromEntries(
      ['co', 'n1', 'k1', 'n2', 'out', 'vm'].map(id => {
        const k = cards.find(x => x.id === id);
        return [id, k ? { x: k.x, y: k.y, h: k.h } : null];
      }),
    );
  });
const eye = async (id: string) => {
  await page.locator(`#layers .ly[data-key="${id}"] .ly-eye`).click();
  await quiet(page);
};

try {
  await still(page);
  const start = await sizes();
  await c.check('the cards are laid out at their words before any is hidden', () => {
    assert((start.n1?.h ?? 0) > 64, `the long note is taller than the smallest a note gets: ${start.n1?.h}`);
    assert((start.k1?.h ?? 0) > 64, `so is the checklist: ${start.k1?.h}`);
    assert((start.vm?.h ?? 0) > 150, `and the memo with its words showing: ${start.vm?.h}`);
  });
  await page.locator('#layers .ly[data-key="co"] .ly-tw').click();

  await c.check('a note hidden in a collection keeps its height, and the cards below it their places', async () => {
    await eye('n1');
    const boxes = await page.locator('#cards [data-id="n1"]').evaluate(e => e.getClientRects().length);
    assert.strictEqual(boxes, 0, 'it has no box');
    assert.deepStrictEqual(await sizes(), start);
  });

  await c.check('so does a checklist', async () => {
    await eye('k1');
    assert.deepStrictEqual(await sizes(), start);
  });

  await c.check('and they stay as they are when another card moves and the board is laid out again', async () => {
    const box = await page.locator('#cards [data-id="out"]').boundingBox();
    assert(box, 'the card outside is on the page');
    await page.mouse.move(box.x + box.width / 2, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 90, box.y + 60, { steps: 5 });
    await page.mouse.up();
    await quiet(page);
    const moved = await sizes();
    assert.notStrictEqual(moved.out?.x, start.out?.x, 'the card outside moved');
    assert.deepStrictEqual({ ...moved, out: null }, { ...start, out: null });
  });

  await c.check('showing them again draws them at the height they had', async () => {
    await eye('n1');
    await eye('k1');
    const shown = await sizes();
    assert.deepStrictEqual({ ...shown, out: null }, { ...start, out: null });
  });

  await c.check('a voice memo hidden keeps its height', async () => {
    await eye('vm');
    await still(page);
    assert.strictEqual((await sizes()).vm?.h, start.vm?.h);
  });

  assert.deepStrictEqual(l.errors, [], 'no page errors');
  c.done();
  console.log('hiddenSizes: ok');
} finally {
  await l.close();
}
