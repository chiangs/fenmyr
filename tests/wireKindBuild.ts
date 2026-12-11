// What a build tells the builder of a wire's kind, with no app: a card's "wires" in the brief carry "kind": "flow" or
// "hierarchy" and none for a plain wire, a hierarchy wire is listed on its parent whichever end it was drawn from, with
// "arrow": "start" when its arrowhead is at the parent, and nothing of how a wire is drawn (angled) reaches the brief or
// the prompt. The prompt says what each kind and "start" mean.
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { cardsOf, promptFor } from './support/builderPrompt.ts';
import { checks } from './support/checks.ts';

const c = checks();
const note = (id: string, x: number, y: number): Card => ({ id, type: 'note', x, y, w: 220, h: 140, body: id });
// a boss over three reports in a row, drawn in mixed directions and held in an order that is none of them; a step to the
// next; and two plain wires, one of a kind this build does not know
const board = {
  id: 'pb',
  cards: [
    note('boss', 260, 0),
    note('K1', 0, 300),
    note('K2', 260, 300),
    note('K3', 520, 300),
    note('F1', 1000, 0),
    note('F2', 1000, 300),
    note('F3', 1000, 600),
  ],
  wires: [
    { id: 'w1', a: 'K3', b: 'boss', kind: 'hierarchy', angled: true, arrow: true, turn: 0.3 },
    { id: 'w2', a: 'F1', b: 'F2', kind: 'flow', arrow: true },
    { id: 'w3', a: 'boss', b: 'K1', kind: 'hierarchy', angled: true },
    { id: 'w4', a: 'K2', b: 'boss', kind: 'hierarchy', angled: true, arrow: 'both' },
    { id: 'w5', a: 'F1', b: 'F3', kind: 'sequence' },
    { id: 'w6', a: 'F2', b: 'F3' },
  ] satisfies Wire[],
};
const { words, list, wires } = cardsOf(promptFor(board));

await c.check('the brief carries kind on a flow and a hierarchy wire, and none on a plain one', () => {
  assert.deepStrictEqual(
    wires.get('F1'),
    [
      { to: 'F2', arrow: 'end', kind: 'flow' },
      { to: 'F3', arrow: 'none' },
    ],
    'a step to the next says flow, and a wire of a kind this build does not know reads as plain and says nothing',
  );
  assert.deepStrictEqual(wires.get('F2'), [{ to: 'F3', arrow: 'none' }], 'a wire with no kind says none');
});

await c.check(
  'a hierarchy wire drawn upward is listed on the parent, start for an arrowhead pointing back at it',
  () => {
    assert.deepStrictEqual(
      wires.get('boss'),
      [
        { to: 'K1', arrow: 'none', kind: 'hierarchy' },
        { to: 'K2', arrow: 'both', kind: 'hierarchy' },
        { to: 'K3', arrow: 'start', kind: 'hierarchy' },
      ],
      'the board holds K3 to boss, boss to K1 and K2 to boss, and the builder reads them under boss, left to right',
    );
    for (const child of ['K1', 'K2', 'K3']) assert.strictEqual(wires.get(child), undefined, `${child} lists no wire`);
  },
);

await c.check('a hierarchy wire whose parent is not sent is left out, not listed on the child', () => {
  const some = cardsOf(promptFor(board, ['K3', 'K1']));
  assert.strictEqual(some.wires.get('K3'), undefined);
  assert.strictEqual(some.wires.get('K1'), undefined);
});

await c.check('nothing of how a wire is drawn reaches the brief or the prompt', () => {
  assert(!/angled|turn/i.test(list), 'the cards the builder reads say nothing of angled or its turn');
  assert(!/angled/i.test(words), 'and the sentence about wires does not either');
});

await c.check('the prompt says what flow, hierarchy and start mean', () => {
  assert.match(
    words,
    /"kind": "flow" is a move to the next step, and "kind": "hierarchy" means the card it goes to is part of this one, or reports to it;/,
    'what each kind means',
  );
  assert.match(
    words,
    /a hierarchy wire is always listed on the parent, so its "arrow" can also be "start", an arrowhead pointing back at this card/,
    'and that a hierarchy wire is listed on its parent, so its arrow can be start',
  );
});

c.done();
console.log('WIRE KIND BUILD OK');
