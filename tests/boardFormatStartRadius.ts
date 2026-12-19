// Format 13: a card made with corners keeps them in `startRadius`, for the selection bar's Corners Reset. Nothing is
// renamed, so a board of format 12 reads as it was and is written as 13, and a card's `startRadius` lasts through a read
// and a write, of a board and of a template or a copy. Plain Node.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { parseBoard, readCards } from '../src/shared/model.ts';
import { storedBoard } from '../src/shared/stored.ts';
import { checks } from './support/checks.ts';

const c = checks();
const again = (x: unknown): unknown => JSON.parse(JSON.stringify(x));
const box = (id: string, more: object = {}) => ({ id, type: 'box', x: 0, y: 0, w: 100, h: 44, r: 0, ...more });

await c.check('the format this build writes is the one after the order step', () => {
  assert.strictEqual(BOARD_FORMAT, 13);
});

await c.check('a format 12 board reads as it was and is written as 13', () => {
  const was = { id: 'b', v: 12, name: 'B', cards: [box('old', { radius: 24 })], wires: [], tray: [box('t')] };
  const read = parseBoard(again(was));
  assert(read);
  assert.deepStrictEqual([read.cards, read.tray], [was.cards, was.tray], 'its cards are as they were');
  const written = storedBoard(read);
  assert.strictEqual(written.v, 13);
  assert.strictEqual(written.cards?.[0]?.startRadius, undefined, 'an older card is given no start of its own');
});

await c.check("a card's startRadius lasts through a read and a write", () => {
  const was = {
    id: 'b',
    v: 13,
    name: 'B',
    cards: [box('piece', { radius: 0, startRadius: 22 })],
    wires: [],
    tray: [box('kept', { radius: 30, startRadius: 12 })],
  };
  const read = parseBoard(again(was));
  assert(read);
  const back = parseBoard(again(storedBoard(read)));
  assert(back);
  assert.deepStrictEqual(
    [back.cards?.[0]?.startRadius, back.tray?.[0]?.startRadius, back.cards?.[0]?.radius],
    [22, 12, 0],
  );
});

await c.check("a template's or a copy's cards keep it", () => {
  const [piece] = readCards(again([box('piece', { radius: 4, startRadius: 22 })]), BOARD_FORMAT);
  assert.strictEqual(piece?.startRadius, 22);
});

c.done();
