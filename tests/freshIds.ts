// What a copy of cards does with ids, with no app: every card and wire gets an id nothing else has, and what a card
// pointed at (a collection's kids and the column of each, a card on a screen, its group, a wire's two ends) points at the
// copies. A card the copy does not hold is dropped from a collection and from a screen's pieces rather than left pointing
// at the original. A copy shares nothing with what it came from, so changing one leaves the other as it was.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { renewAll, renewal, renewCard, renewWire } from '../src/shared/freshIds.ts';
import { type Card, readCards, type Wire } from '../src/shared/model.ts';
import { card as made1 } from './support/zipKit.ts';

// a card read the way a board file's are, so it is whole whatever the test leaves out
const card = (c: { id: string; type: string; [more: string]: unknown }): Card => {
  const [one] = readCards([made1(c.id, c.type, c)], BOARD_FORMAT);
  if (!one) throw new Error(`no card ${c.id}`);
  return one;
};

let n = 0;
const mint = () => `new${++n}`;

const cards: Card[] = [
  card({ id: 'sc', type: 'screen' }),
  card({ id: 'on', type: 'note', onFrame: 'sc' }),
  card({ id: 'k1', type: 'note', group: 'g' }),
  card({ id: 'k2', type: 'note', group: 'g' }),
  card({ id: 'col', type: 'collection', kids: ['k1', 'k2', 'gone'], colOf: { k1: 0, k2: 1, gone: 1 }, kanban: true }),
  card({ id: 'lone', type: 'note', group: 'h' }),
];
const tray: Card[] = [card({ id: 't1', type: 'note' })];
const wires: Wire[] = [
  { id: 'w1', a: 'k1', b: 'k2', arrow: true, label: 'then' },
  { id: 'w2', a: 'lone', b: 'on', dash: true },
];
const before = JSON.stringify({ cards, wires, tray });

const made = renewAll({ cards, wires, tray }, mint);
const idOf = (list: Card[], i: number) => list[i]?.id ?? '';
const new_ = (list: Card[], i: number) => {
  const one = list[i];
  if (!one) throw new Error(`no card ${i}`);
  return one;
};

{
  const all = [...made.cards, ...made.tray].map(c => c.id).concat(made.wires.map(l => l.id));
  assert.strictEqual(new Set(all).size, all.length, 'every id is different from the others');
  const old = new Set([...cards, ...tray].map(c => c.id).concat(wires.map(l => l.id)));
  assert.ok(
    all.every(i => !old.has(i)),
    'and none is one the original had',
  );
  assert.strictEqual(made.cards.length, cards.length, 'the cards are all there');
  assert.strictEqual(made.tray.length, tray.length, 'and the tray');
  assert.strictEqual(made.wires.length, wires.length, 'and the wires');
}

const col = new_(made.cards, 4);
assert.ok(col.type === 'collection', 'the collection stays a collection');
assert.deepStrictEqual(
  col.kids,
  [idOf(made.cards, 2), idOf(made.cards, 3)],
  'its kids are the copies, without the one that was gone',
);
assert.deepStrictEqual(
  col.colOf,
  { [idOf(made.cards, 2)]: 0, [idOf(made.cards, 3)]: 1 },
  'and each copy keeps its column',
);
assert.strictEqual(new_(made.cards, 1).onFrame, idOf(made.cards, 0), 'a card on a screen is on the copy of it');
assert.strictEqual(new_(made.cards, 2).group, new_(made.cards, 3).group, 'cards of one group stay in one group');
assert.notStrictEqual(new_(made.cards, 2).group, 'g', 'which is a new one');
assert.notStrictEqual(new_(made.cards, 5).group, new_(made.cards, 2).group, 'and another group stays another');
assert.deepStrictEqual(
  made.wires.map(l => [l.a, l.b]),
  [
    [idOf(made.cards, 2), idOf(made.cards, 3)],
    [idOf(made.cards, 5), idOf(made.cards, 1)],
  ],
  'a wire joins the copies',
);
assert.deepStrictEqual(
  [made.wires[0]?.arrow, made.wires[0]?.label, made.wires[1]?.dash],
  [true, 'then', true],
  'and keeps its look and its words',
);
assert.strictEqual(JSON.stringify({ cards, wires, tray }), before, 'the original is untouched');

// the same once the new ids are put back: nothing else differs
{
  const back = new Map([...made.cards, ...made.tray].map((c, i) => [c.id, [...cards, ...tray][i]?.id ?? ''] as const));
  const un = (id: string) => back.get(id) ?? id;
  const restored = [...made.cards, ...made.tray].map(c => {
    const r = { ...c, id: un(c.id) };
    if (r.type === 'collection') {
      r.kids = r.kids.map(un);
      if (r.colOf) r.colOf = Object.fromEntries(Object.entries(r.colOf).map(([k, v]) => [un(k), v]));
    }
    if (r.onFrame) r.onFrame = un(r.onFrame);
    if (r.group) r.group = r.group === new_(made.cards, 5).group ? 'h' : 'g';
    return r;
  });
  const kept = cards.map(c => (c.type === 'collection' ? { ...c, kids: ['k1', 'k2'], colOf: { k1: 0, k2: 1 } } : c));
  assert.deepStrictEqual(restored, [...kept, ...tray], 'a copy is the board it came from but for its ids');
}

// a copy shares nothing with its original
{
  const list = card({ id: 'cl', type: 'checklist', items: [{ t: 'one', done: false }] });
  const r = renewal([list], mint);
  const copy = renewCard(list, r, mint);
  assert.ok(copy.type === 'checklist' && list.type === 'checklist');
  copy.items?.push({ t: 'two', done: true });
  assert.strictEqual(list.items?.length, 1, 'a list in the copy is its own');
}

// a card renewed alone, as an Option-drag does, keeps what it points at that was not copied only where it can
{
  const r = renewal([new_(cards, 1)], mint);
  const alone = renewCard(new_(cards, 1), r, mint);
  assert.strictEqual(alone.onFrame, undefined, 'a card whose screen was not copied is no longer on one');
  const ends = renewWire({ id: 'x', a: 'k1', b: 'on' }, r, mint);
  assert.deepStrictEqual([ends.a, ends.b], ['k1', r.cards.on], 'a wire end that was not copied keeps the original');
}

console.log('ok');
