// Format 12 (#518): order keys and ids for the lists whose order means something. Nothing is renamed, so a board of
// format 11 reads as it was, and is written as 12 once it has its keys. Plain Node.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { parseBoard } from '../src/shared/model.ts';
import { keepOrder } from '../src/shared/orderOnBoard.ts';
import { storedBoard } from '../src/shared/stored.ts';

assert.ok(BOARD_FORMAT >= 12, 'the format this build writes is after the order step');
const was = {
  id: 'b',
  v: 11,
  name: 'B',
  cards: [
    { id: 'a', type: 'note', x: 0, y: 0, w: 100, h: 100, body: 'x' },
    { id: 'l', type: 'checklist', x: 0, y: 0, w: 100, h: 100, items: [{ t: 'one', done: true }] },
  ],
  wires: [],
  tray: [],
};
const read = parseBoard(structuredClone(was));
assert(read);
assert.deepStrictEqual(read.cards, was.cards, 'a format 11 board reads as it was');
keepOrder(read);
const written = storedBoard(read);
assert.strictEqual(written.v, BOARD_FORMAT);
assert(
  written.cards?.every(c => typeof c.ord === 'string'),
  'and is written with its keys',
);
console.log('BOARD FORMAT 12 OK');
