// What a build sends the builder of the wires between the cards it sends, which way each points and what is written on
// it, with no app. A card's brief lists the wires drawn from it: the card at the other end, "end" for an arrow that points
// to it, "both" for one that points both ways, "none" for a wire that points nowhere, and its words when it has some. A
// wire to a card that is not sent, such as the board's own rules, is left out, and so is one whose other end is not
// selected when only some cards are. The prompt says what the list means.
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { cardsOf, promptFor } from './support/builderPrompt.ts';

const note = (id: string, y: number): Card => ({ id, type: 'note', x: 0, y, w: 220, h: 140, body: id });
const board = {
  id: 'pb',
  cards: [
    note('cart', 0),
    note('pay', 300),
    note('done', 600),
    { id: 'rules', type: 'doc', x: 400, y: 0, w: 240, h: 52, body: 'Never use gradients.', role: 'rules' },
  ] satisfies Card[],
  wires: [
    { id: 'w1', a: 'cart', b: 'pay', arrow: true, label: 'checks out' },
    { id: 'w2', a: 'pay', b: 'done', arrow: 'both', label: '  talks to  ' },
    { id: 'w3', a: 'done', b: 'cart' },
    { id: 'w4', a: 'cart', b: 'rules', arrow: true },
    { id: 'w5', a: 'pay', b: 'cart', arrow: false },
  ] satisfies Wire[],
};

// nothing is selected, so every card is sent, but the rules, whose wire goes unsent
const whole = cardsOf(promptFor(board));
assert.deepStrictEqual([...whole.wires.keys()], ['cart', 'pay', 'done'], 'the three notes are sent, and not the rules');
assert.deepStrictEqual(
  whole.wires.get('cart'),
  [{ to: 'pay', arrow: 'end', label: 'checks out' }],
  'cart’s wire to pay, whose arrow is true, points to it, and says what is written on it; its wire to the rules is left out',
);
assert.deepStrictEqual(
  whole.wires.get('pay'),
  [
    { to: 'cart', arrow: 'none' },
    { to: 'done', arrow: 'both', label: 'talks to' },
  ],
  'pay’s two, cart above done: to cart, whose arrow is false, pointing nowhere, with none, and to done pointing both ways, with its words trimmed',
);
assert.deepStrictEqual(whole.wires.get('done'), [{ to: 'cart', arrow: 'none' }], 'a wire with no arrow says none');
assert.match(
  whole.words,
  /"wires" on a card lists the wires drawn from it to another card here, in the order of where those cards sit, top to bottom then left to right, which is the order its branches are checked in, each with that card's id as "to" and "arrow": "end" when it points to that card, "both" when it points both ways, "none" when it points nowhere, and "label", the words on the wire, when it has any/,
  'the prompt says what the list means',
);

// a wire whose other end is not among the cards chosen is left out
const chosen = cardsOf(promptFor(board, ['cart', 'done']));
assert.deepStrictEqual([...chosen.wires.keys()], ['cart', 'done'], 'two cards are sent');
assert.deepStrictEqual(chosen.wires.get('cart'), undefined, 'cart’s wire to pay, which is not sent, is left out');
assert.deepStrictEqual(chosen.wires.get('done'), [{ to: 'cart', arrow: 'none' }], 'and done’s to cart stays');
console.log('WIRE ARROWS BUILD OK');
