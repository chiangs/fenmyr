// Myra can wire up cards she adds in the same reply: an add entry takes a key, her name for the card, since a card she adds
// gets an id she never sees, and a connect end is a card's id or a key. An existing card's id always wins over a key, so a
// key can't take over a card; an end that is neither drops its wire alone; and two cards with one key leave it to the
// first. A key is read where it enters, only on an add, and one that isn't a string drops alone with the card still added.
// The cards and the wires come back with one Undo. In Node: the plan works on a copy of the board's lists.
import './support/nodePage.ts';
import assert from 'node:assert';
import { listsOf, recordOf } from '../src/shared/changes.ts';
import type { Card, Wire } from '../src/shared/model.ts';
import { type MyraReply, parseReply } from '../src/shared/myraReply.ts';
import { planDo, planUndo } from '../src/shared/replyUndo.ts';
import { planBoard } from '../src/web/myra/plan.ts';
import { checks } from './support/checks.ts';

const note = (id: string): Card => ({ id, type: 'note', x: 0, y: 0, w: 220, h: 140, title: id });
const lists = () => {
  const wires: Wire[] = [];
  return { cards: [note('x'), note('dup')], tray: [], wires };
};
const sees = { sel: [], pictures: false, vaults: [], web: false, added: [] };
const view = { center: { x: 0, y: 0 }, open: { x: 0, y: 0 }, editing: null, centreShowing: () => ({ x: 0, y: 0 }) };
const planOn = (b: ReturnType<typeof lists>, reply: MyraReply) =>
  planBoard(b, { reply, q: '', ctx: { asked: false, used: [], sees }, pictures: [], template: null, notes: [] }, view);
const plan = (json: unknown) => {
  const b = lists();
  planOn(b, parseReply(json));
  return b;
};
const titleOf = (c: Card | undefined) => (c?.type === 'note' ? c.title : undefined);
// the card with a title, and the wires as the titles of the cards each joins
const named = (b: ReturnType<typeof lists>, title: string) => b.cards.find(x => titleOf(x) === title);
const joins = (b: ReturnType<typeof lists>) =>
  b.wires.map(w => [titleOf(b.cards.find(x => x.id === w.a)), titleOf(b.cards.find(x => x.id === w.b))]);
const three = [
  { type: 'note', title: 'Request', key: 'req' },
  { type: 'note', title: 'Approve', key: 'ok' },
  { type: 'note', title: 'Done', key: 'done' },
];
const c = checks();

await c.check('a key is read on an add, and one that is not a string drops alone with the card still added', () => {
  assert.strictEqual(parseReply({ add: [{ type: 'note', key: 'a' }] }).add?.[0]?.key, 'a');
  for (const odd of [7, null, true, {}, ['a']]) {
    const got = parseReply({
      say: 'hi',
      add: [
        { type: 'note', title: 'T', key: odd },
        { type: 'note', key: 'b' },
      ],
    });
    assert.strictEqual(got.say, 'hi', `${JSON.stringify(odd)} leaves the rest of the reply`);
    assert.strictEqual(got.add?.length, 2, `${JSON.stringify(odd)} leaves both cards`);
    assert.strictEqual(got.add?.[0]?.title, 'T', 'the card keeps its other fields');
    assert.strictEqual(got.add?.[0]?.key, undefined, JSON.stringify(odd));
    assert.strictEqual(got.add?.[1]?.key, 'b', 'and the next card keeps its key');
  }
});

await c.check('three notes added with keys and joined by key land 3 cards and 2 wires between the right cards', () => {
  const b = plan({
    add: three,
    connect: [
      { a: 'req', b: 'ok', kind: 'flow', label: 'sent' },
      { a: 'ok', b: 'done', arrow: 'both', label: 'yes', dash: true, angled: true },
    ],
  });
  assert.strictEqual(b.cards.length, 5, 'the two it had and three new');
  assert.strictEqual(b.wires.length, 2);
  assert.deepStrictEqual(joins(b), [
    ['Request', 'Approve'],
    ['Approve', 'Done'],
  ]);
  const [first, second] = b.wires;
  assert.strictEqual(first?.kind, 'flow');
  assert.strictEqual(first?.arrow, true, 'a flow wire gets its arrowhead');
  assert.strictEqual(first?.label, 'sent');
  assert.strictEqual(second?.arrow, 'both');
  assert.strictEqual(second?.label, 'yes');
  assert.strictEqual(second?.dash, true);
  assert.strictEqual(second?.angled, true);
  const ids = b.cards.map(x => x.id);
  assert.ok(!['req', 'ok', 'done'].some(k => ids.includes(k)), 'a key is never a card’s id');
});

await c.check('a pair joins by key too, and a new card joins an existing one by its id', () => {
  const b = plan({
    add: three,
    connect: [['req', 'ok'], { a: 'x', b: 'done' }, { a: 'req', b: 'x', kind: 'hierarchy' }],
  });
  assert.deepStrictEqual(joins(b), [
    ['Request', 'Approve'],
    ['x', 'Done'],
    ['Request', 'x'],
  ]);
  assert.strictEqual(b.wires[2]?.kind, 'hierarchy');
});

await c.check('an unknown key drops its wire alone and the others stay', () => {
  const b = plan({
    add: three,
    connect: [{ a: 'req', b: 'nope' }, { a: 'nope', b: 'ok' }, ['nope', 'nope'], { a: 'ok', b: 'done', label: 'kept' }],
  });
  assert.strictEqual(b.cards.length, 5, 'every card is still added');
  assert.deepStrictEqual(joins(b), [['Approve', 'Done']]);
  assert.strictEqual(b.wires[0]?.label, 'kept');
});

await c.check('a wire from a card to itself is never drawn, by key or by id', () => {
  const b = plan({ add: three, connect: [['req', 'req'], ['x', 'x'], { a: 'req', b: 'ok' }] });
  assert.deepStrictEqual(joins(b), [['Request', 'Approve']]);
});

await c.check('an existing id beats a key of the same name', () => {
  const b = plan({
    add: [
      { type: 'note', title: 'Mine', key: 'dup' },
      { type: 'note', title: 'Other', key: 'other' },
    ],
    connect: [['dup', 'other']],
  });
  assert.deepStrictEqual(joins(b), [['dup', 'Other']], 'it joins the card that was there, not the one with the key');
  assert.strictEqual(b.wires[0]?.a, 'dup');
});

await c.check('two cards with one key leave it to the first', () => {
  const b = plan({
    add: [
      { type: 'note', title: 'First', key: 'same' },
      { type: 'note', title: 'Second', key: 'same' },
      { type: 'note', title: 'Third', key: 'third' },
    ],
    connect: [['same', 'third']],
  });
  assert.deepStrictEqual(joins(b), [['First', 'Third']]);
  assert.ok(named(b, 'Second'), 'the second card is still added');
});

await c.check('a key on an edit is no name for a card', () => {
  const b = plan({ edit: [{ id: 'x', title: 'Edited', key: 'k' }], connect: [['k', 'dup']] });
  assert.strictEqual(titleOf(named(b, 'Edited')), 'Edited', 'the edit still applies');
  assert.deepStrictEqual(b.wires, [], 'but nothing answers to its key');
});

await c.check('one Undo takes the cards and the wires back', () => {
  const board = lists();
  const planned = lists();
  planOn(
    planned,
    parseReply({
      add: three,
      connect: [
        { a: 'req', b: 'ok', kind: 'flow' },
        { a: 'ok', b: 'done', kind: 'flow' },
        { a: 'x', b: 'req' },
      ],
    }),
  );
  const record = recordOf(listsOf(board), planned);
  assert.strictEqual(record.cards.length, 3, 'the plan changes three cards');
  assert.strictEqual(record.wires.length, 3, 'and three wires');
  const done = planDo(record, board, new Set());
  assert.strictEqual(done.lists.cards.length, 5);
  assert.strictEqual(done.lists.wires.length, 3);
  const back = planUndo(record, done.lists, new Set());
  assert.deepStrictEqual(back.lists.cards.map(x => x.id).toSorted(), ['dup', 'x']);
  assert.deepStrictEqual(back.lists.wires, [], 'the wires went with them');
});

c.done();
console.log('REPLY KEYS OK');
