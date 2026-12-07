// Tests with no app that removing cards takes the wires, kids, columns and screen links that named them along, leaves a
// locked card when asked, and keeps the order of what stays and every field it does not name.
import assert from 'node:assert';
import { check } from '../src/shared/boardInvariants.ts';
import type { Card, Wire } from '../src/shared/model.ts';
import { removeCards } from '../src/shared/removeCards.ts';

const frame = { x: 0, y: 0, w: 10, h: 10 };
const note = (id: string, more: { locked?: boolean; onFrame?: string } = {}): Card => ({
  id,
  type: 'note',
  ...frame,
  ...more,
});
const collection = (id: string, kids: string[], colOf?: Record<string, number>): Card => ({
  id,
  type: 'collection',
  kids,
  ...(colOf ? { colOf } : {}),
  ...frame,
});
const wire = (id: string, a: string, b: string): Wire => ({ id, a, b });
type Lists = { cards: Card[]; tray: Card[]; wires: Wire[]; trayWires?: Wire[] };
const board = (b: Partial<Lists>): Lists => ({ cards: [], tray: [], wires: [], ...b });
const ids = (list: { id: string }[]) => list.map(x => x.id);
const FREE = { respectLock: false };

const cases: [string, () => void][] = [
  [
    'the card goes from the board and from Unsorted, and is returned',
    () => {
      const b = board({ cards: [note('a'), note('b')], tray: [note('c'), note('d')] });
      const out = removeCards(b, ['a', 'c'], FREE);
      assert.deepStrictEqual(ids(out).sort(), ['a', 'c']);
      assert.deepStrictEqual(ids(b.cards), ['b']);
      assert.deepStrictEqual(ids(b.tray), ['d']);
      assert.deepStrictEqual(check(b), []);
    },
  ],
  [
    'a wire with an end on a removed card goes, from the board and from Unsorted, and the others stay',
    () => {
      const b = board({
        cards: [note('a'), note('b'), note('c')],
        tray: [note('t'), note('u')],
        wires: [wire('w1', 'a', 'b'), wire('w2', 'b', 'c'), wire('w3', 'c', 'a')],
        trayWires: [wire('t1', 't', 'u'), wire('t2', 'u', 'b')],
      });
      removeCards(b, ['a', 't'], FREE);
      assert.deepStrictEqual(ids(b.wires), ['w2']);
      assert.deepStrictEqual(ids(b.trayWires ?? []), ['t2']);
      assert.deepStrictEqual(check(b), []);
    },
  ],
  [
    'a board with no tray wires gets none',
    () => {
      const b = board({ cards: [note('a')] });
      removeCards(b, ['a'], FREE);
      assert.ok(!('trayWires' in b));
    },
  ],
  [
    'the id leaves every collection’s kids and colOf, in order, and a collection that is itself removed is no problem',
    () => {
      const b = board({
        cards: [
          collection('k1', ['a', 'b', 'c'], { a: 0, b: 1, c: 0 }),
          collection('k2', ['c', 'a']),
          note('a'),
          note('b'),
          note('c'),
        ],
        tray: [collection('k3', ['a', 'b'], { a: 1, b: 2 })],
      });
      removeCards(b, ['a', 'k2'], FREE);
      const [k1] = b.cards;
      assert.deepStrictEqual(k1?.type === 'collection' && k1.kids, ['b', 'c']);
      assert.deepStrictEqual(k1?.type === 'collection' && k1.colOf, { b: 1, c: 0 });
      assert.deepStrictEqual(ids(b.cards), ['k1', 'b', 'c']);
      const [k3] = b.tray;
      assert.deepStrictEqual(k3?.type === 'collection' && [k3.kids, k3.colOf], [['b'], { b: 2 }]);
      assert.deepStrictEqual(check(b), []);
    },
  ],
  [
    'an onFrame that names a removed card is deleted, and one that names a card that stays is kept',
    () => {
      const b = board({
        cards: [note('screen'), note('x', { onFrame: 'screen' }), note('y', { onFrame: 'other' }), note('other')],
        tray: [note('z', { onFrame: 'screen' })],
      });
      removeCards(b, ['screen'], FREE);
      assert.ok(!('onFrame' in (b.cards[0] ?? {})) && !('onFrame' in (b.tray[0] ?? {})));
      assert.strictEqual(b.cards[1]?.onFrame, 'other');
      assert.deepStrictEqual(check(b), []);
    },
  ],
  [
    'a locked card stays with respectLock, and everything that names it, and goes without it',
    () => {
      const make = () =>
        board({
          cards: [
            note('a', { locked: true }),
            note('b'),
            collection('k', ['a', 'b'], { a: 0, b: 0 }),
            note('f', { onFrame: 'a' }),
          ],
          wires: [wire('w', 'a', 'b')],
        });
      const kept = make();
      assert.deepStrictEqual(ids(removeCards(kept, ['a', 'b'], { respectLock: true })), ['b']);
      assert.deepStrictEqual(ids(kept.cards), ['a', 'k', 'f']);
      assert.deepStrictEqual(ids(kept.wires), []);
      const k = kept.cards[1];
      assert.deepStrictEqual(k?.type === 'collection' && k.kids, ['a']);
      assert.strictEqual(kept.cards[2]?.onFrame, 'a');
      assert.deepStrictEqual(check(kept), []);

      const all = make();
      assert.deepStrictEqual(ids(removeCards(all, ['a', 'b'], FREE)).sort(), ['a', 'b']);
      assert.deepStrictEqual(ids(all.cards), ['k', 'f']);
      assert.deepStrictEqual(check(all), []);
    },
  ],
  [
    'only locked cards asked for, with respectLock, changes nothing',
    () => {
      const b = board({ cards: [note('a', { locked: true }), note('b')], wires: [wire('w', 'a', 'b')] });
      assert.deepStrictEqual(removeCards(b, ['a'], { respectLock: true }), []);
      assert.deepStrictEqual(ids(b.cards), ['a', 'b']);
      assert.deepStrictEqual(ids(b.wires), ['w']);
    },
  ],
  [
    'what stays keeps its order and every field, including one this build does not know',
    () => {
      const odd = Object.assign(note('b'), { fromTheFuture: { n: 1 } });
      const b = board({
        cards: [note('e'), note('a'), odd, note('d'), note('c')],
        wires: [Object.assign(wire('w1', 'e', 'd'), { shape: 'later' }), wire('w2', 'a', 'b')],
      });
      const before = JSON.parse(JSON.stringify({ e: b.cards[0], d: b.cards[3], c: b.cards[4], w1: b.wires[0] }));
      removeCards(b, ['a'], FREE);
      assert.deepStrictEqual(ids(b.cards), ['e', 'b', 'd', 'c']);
      assert.strictEqual(b.cards[1], odd);
      assert.deepStrictEqual(b.cards[1], Object.assign(note('b'), { fromTheFuture: { n: 1 } }));
      assert.deepStrictEqual({ e: b.cards[0], d: b.cards[2], c: b.cards[3], w1: b.wires[0] }, before);
    },
  ],
  [
    'ids that are on no list change nothing',
    () => {
      const b = board({ cards: [note('a')], wires: [wire('w', 'a', 'a')] });
      assert.deepStrictEqual(removeCards(b, ['nope'], FREE), []);
      assert.deepStrictEqual(ids(b.cards), ['a']);
      assert.deepStrictEqual(ids(b.wires), ['w']);
    },
  ],
];

for (const [name, run] of cases) {
  run();
  console.log('ok', name);
}
