// Dragging a card's row in Layers, inside a collection, puts the card at the new place in the collection, not in the stack
// of the board: the row says which collection it sits in, and the drop reads that.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const kid = (id: string, x: number) => card(id, 'note', { x, y: 400, w: 220, h: 100, r: 0, color: 'white', title: id });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Zq',
  cards: [
    card('co', 'collection', {
      x: 0,
      y: 0,
      w: 288,
      h: 300,
      r: 0,
      name: 'Zqcollection',
      kids: ['a', 'b', 'c'],
      cols: 1,
    }),
    kid('a', 0),
    kid('b', 260),
    kid('c', 520),
  ],
  view: { x: 60, y: 40, z: 0.5 },
});
const l = await launch({ boards: [onPage], open: 'b1' });
const { page } = l;
const kids = () =>
  page.evaluate(() => {
    const co = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'co');
    return co?.type === 'collection' ? co.kids : null;
  });
try {
  await still(page);
  assert.deepStrictEqual(await kids(), ['a', 'b', 'c'], 'the collection starts in the order it was made in');
  const row = (id: string) => page.locator(`#layers .ly[data-key="${id}"]`);
  await row('co').locator('.ly-tw').click();
  await still(page);
  const target = await row('c').boundingBox();
  assert(target, 'the last card has a row in Layers');
  await row('a').dragTo(row('c'), { targetPosition: { x: 20, y: target.height - 3 } });
  await still(page);
  assert.deepStrictEqual(await kids(), ['b', 'c', 'a'], 'a card dropped below the last one is last in the collection');
  assert.deepStrictEqual(l.errors, [], 'no page errors');
  console.log('layersInCollection: ok');
} finally {
  await l.close();
}
