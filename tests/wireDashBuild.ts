// What a build tells the builder of a dashed wire, with no app: its entry in a card's brief says "optional": true, and a
// solid wire, or one saved with dash false, says nothing of the kind. The prompt says what that means, a secondary route
// the person can skip, and never mentions how the line is drawn.
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { cardsOf, promptFor } from './support/builderPrompt.ts';

const note = (id: string, y: number): Card => ({ id, type: 'note', x: 0, y, w: 220, h: 140, body: id });
const board = {
  id: 'pb',
  cards: [note('cart', 0), note('pay', 300), note('gift', 600), note('done', 900)],
  wires: [
    { id: 'w1', a: 'cart', b: 'pay', arrow: true },
    { id: 'w2', a: 'cart', b: 'gift', arrow: true, dash: true, label: '  maybe  ', bend: 30, w: 4 },
    { id: 'w3', a: 'gift', b: 'done', dash: true },
    { id: 'w4', a: 'pay', b: 'done', dash: false },
    { id: 'w5', a: 'pay', b: 'gift' },
  ] satisfies Wire[],
};

const { words, list, wires } = cardsOf(promptFor(board));
assert.deepStrictEqual(
  wires.get('cart'),
  [
    { to: 'pay', arrow: 'end' },
    { to: 'gift', arrow: 'end', label: 'maybe', optional: true },
  ],
  'a dashed wire is marked optional beside its arrow and words, and a solid one is not',
);
assert.deepStrictEqual(wires.get('gift'), [{ to: 'done', arrow: 'none', optional: true }], 'whatever its arrow');
assert.deepStrictEqual(
  wires.get('pay'),
  [
    { to: 'done', arrow: 'none' },
    { to: 'gift', arrow: 'none' },
  ],
  'a wire saved with dash false, and a plain one, say nothing of being optional',
);
assert.match(
  words,
  /"optional": true marks a dashed wire, a secondary route the person can skip, so build it as one and never as the main path/,
  'the prompt says what optional means: a route the person can skip, built as a secondary one',
);
assert(!/dash/i.test(list), 'and the builder is never sent how a line is drawn');
console.log('WIRE DASH BUILD OK');
