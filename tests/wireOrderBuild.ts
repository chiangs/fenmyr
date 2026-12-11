// What a build tells the builder of the order of a card's wires, with no app: a card's "wires" in the brief come in the
// order of where their cards sit, top to bottom and then left to right, whatever order the board holds them in, so an org
// chart's children read left to right and a decision's branches top to bottom. An angled wire is only how a line is drawn,
// so nothing of it reaches the brief or the prompt. The prompt says what the order is.
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { brief, screensOf, wiresOf } from '../src/web/proto/brief.ts';
import { sendList } from '../src/web/proto/sketchSend.ts';
import { cardsOf, promptFor } from './support/builderPrompt.ts';
import { checks } from './support/checks.ts';

const c = checks();
const note = (id: string, x: number, y: number): Card => ({ id, type: 'note', x, y, w: 220, h: 140, body: id });
// a boss over three reports in a row, and a question over three answers one under another; each card's wires are held
// in an order that is neither
const board = {
  id: 'pb',
  cards: [
    note('boss', 260, 0),
    note('K1', 0, 300),
    note('K2', 260, 300),
    note('K3', 520, 300),
    note('ask', 1000, 0),
    note('yes', 1000, 300),
    note('maybe', 1000, 600),
    note('no', 1000, 900),
  ],
  wires: [
    { id: 'w1', a: 'boss', b: 'K3', arrow: true, angled: true, turn: 0.3 },
    { id: 'w2', a: 'ask', b: 'no', arrow: true, angled: true },
    { id: 'w3', a: 'boss', b: 'K1', arrow: true, angled: true },
    { id: 'w4', a: 'ask', b: 'yes', arrow: true, angled: true },
    { id: 'w5', a: 'boss', b: 'K2', arrow: true, angled: true },
    { id: 'w6', a: 'ask', b: 'maybe', arrow: true, angled: true, dash: true },
  ] satisfies Wire[],
};
const { words, list, wires } = cardsOf(promptFor(board));

await c.check('a card’s wires come in the order of where their cards sit, left to right for a row', () => {
  assert.deepStrictEqual(
    wires.get('boss'),
    [
      { to: 'K1', arrow: 'end' },
      { to: 'K2', arrow: 'end' },
      { to: 'K3', arrow: 'end' },
    ],
    'the board holds the boss’s wires K3, K1, K2, and the builder reads them as the cards sit',
  );
});

await c.check('a decision’s branches come top to bottom, each keeping its own words and optional mark', () => {
  assert.deepStrictEqual(
    wires.get('ask'),
    [
      { to: 'yes', arrow: 'end' },
      { to: 'maybe', arrow: 'end', optional: true },
      { to: 'no', arrow: 'end' },
    ],
    'the board holds them no, yes, maybe',
  );
});

await c.check('only the wires of the cards sent are listed, and still in order', () => {
  const some = cardsOf(promptFor(board, ['boss', 'K3', 'K1']));
  assert.deepStrictEqual(
    some.wires.get('boss'),
    [
      { to: 'K1', arrow: 'end' },
      { to: 'K3', arrow: 'end' },
    ],
    'the wire to K2, which is not sent, is left out, and the others keep the order the cards sit in',
  );
});

await c.check('nothing of an angled wire reaches the brief or the prompt', () => {
  assert(!/angled|turn/i.test(list), 'the cards the builder reads say nothing of angled or its turn');
  assert(!/angled/i.test(words), 'and the sentence about wires does not either');
});

await c.check('the prompt says a card’s wires are listed in the order its branches are checked in', () => {
  assert.match(
    words,
    /"wires" on a card lists the wires drawn from it to another card here, in the order of where those cards sit, top to bottom then left to right, which is the order its branches are checked in, each with that card's id as "to"/,
    'the order is stated where the list is explained',
  );
});

await c.check('a wire to a stroke is ordered by where the stroke sits, whichever sketch it is in', () => {
  const stroke = (id: string, x: number, y: number): Card => ({
    id,
    type: 'drawing',
    x,
    y,
    w: 30,
    h: 30,
    ow: 30,
    oh: 30,
    pts: [[0, 0]],
  });
  const cards = [note('n', 5000, 5000), stroke('right', 900, 0), stroke('left', 0, 0)];
  const items = sendList(cards, cards);
  const wired = wiresOf(items, [
    { id: 'a', a: 'n', b: 'right' },
    { id: 'b', a: 'n', b: 'left' },
  ]);
  const n = items.find(i => i.type === 'note');
  assert(n, 'the note is sent');
  assert.deepStrictEqual(
    wired.get('n'),
    [
      { to: 'left', arrow: 'none' },
      { to: 'right', arrow: 'none' },
    ],
    'the board holds the wire to the right-hand sketch first, and the left-hand sketch is read first',
  );
  assert.deepStrictEqual(brief(n, screensOf(cards), wired).wires, wired.get('n'), 'and the note’s entry lists them so');
});

c.done();
console.log('WIRE ORDER BUILD OK');
