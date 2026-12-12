// Myra can take a wire off the board without taking a card off: her reply's disconnect list names the two cards a wire joins
// and planning it removes one wire, the one from the first card to the second or else the one the other way, as a wire's
// words are found, so two cards joined each way lose only the one named. Both cards, every other wire and a pair that joins
// nothing stay as they were. It runs before the wires she draws, so one reply can take a wire off and draw its replacement
// between the same two cards. The list is read where it enters, and an entry of the wrong kind drops alone. The plan lands
// on the board though both its cards stay, which a wire taken off with a card the person changed since does not, and one
// Undo puts it back. In Node: the plan works on a copy of the board's lists.
import './support/nodePage.ts';
import assert from 'node:assert';
import { summaryLines } from '../src/shared/changeSummary.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import type { Card, Wire } from '../src/shared/model.ts';
import { type MyraReply, parseReply } from '../src/shared/myraReply.ts';
import { planDo, planUndo } from '../src/shared/replyUndo.ts';
import { planBoard } from '../src/web/myra/plan.ts';
import { checks } from './support/checks.ts';

const note = (id: string): Card => ({ id, type: 'note', x: 0, y: 0, w: 220, h: 140, title: id });
const lists = () => {
  const wires: Wire[] = [
    { id: 'ab', a: 'a', b: 'b', label: 'over £1,000' },
    { id: 'ba', a: 'b', b: 'a' },
    { id: 'ac', a: 'a', b: 'c', arrow: true },
    { id: 'bc', a: 'b', b: 'c', label: 'kept' },
  ];
  return { cards: [note('a'), note('b'), note('c')], tray: [], wires };
};
const sees = { sel: [], pictures: false, vaults: [], web: false, added: [] };
const view = { center: { x: 0, y: 0 }, open: { x: 0, y: 0 }, editing: null, centreShowing: () => ({ x: 0, y: 0 }) };
const plan = (reply: MyraReply) => {
  const b = lists();
  planBoard(b, { reply, q: '', ctx: { asked: false, used: [], sees }, pictures: [], template: null, notes: [] }, view);
  return { wires: b.wires.map(w => w.id), cards: b.cards.map(x => x.id) };
};
const c = checks();

await c.check('the list is read, and an entry of the wrong kind drops alone', () => {
  assert.deepStrictEqual(parseReply({ say: 'x', disconnect: [['a', 'b']] }).disconnect, [['a', 'b']]);
  for (const odd of ['a', 7, null, {}, [['a']], [['a', 1]], [['a', 'b', 'c']], [['a', 'b'], 'x']]) {
    const got = parseReply({ say: 'hi', disconnect: odd });
    assert.strictEqual(got.say, 'hi', `${JSON.stringify(odd)} leaves the rest of the reply`);
    assert.strictEqual(got.disconnect, undefined, JSON.stringify(odd));
  }
});

await c.check('the wire named is taken off, and the one the other way stays, and both cards', () => {
  assert.deepStrictEqual(plan({ disconnect: [['a', 'b']] }), { wires: ['ba', 'ac', 'bc'], cards: ['a', 'b', 'c'] });
  assert.deepStrictEqual(plan({ disconnect: [['b', 'a']] }), { wires: ['ab', 'ac', 'bc'], cards: ['a', 'b', 'c'] });
  assert.deepStrictEqual(plan({ disconnect: [['b', 'c']] }).wires, ['ab', 'ba', 'ac'], 'one wire between two cards');
});

await c.check('with none that way it is the one the other way, and each entry takes one wire', () => {
  assert.deepStrictEqual(
    plan({ disconnect: [['c', 'a']] }).wires,
    ['ab', 'ba', 'bc'],
    'c to a is the wire from a to c',
  );
  assert.deepStrictEqual(
    plan({
      disconnect: [
        ['a', 'b'],
        ['a', 'b'],
      ],
    }).wires,
    ['ac', 'bc'],
    'twice takes both wires between them',
  );
  assert.deepStrictEqual(
    plan({
      disconnect: [
        ['a', 'b'],
        ['b', 'c'],
      ],
    }).wires,
    ['ba', 'ac'],
    'more than one pair',
  );
});

await c.check('a pair that joins nothing, or a card that is not there, leaves every wire as it was', () => {
  const was = { wires: ['ab', 'ba', 'ac', 'bc'], cards: ['a', 'b', 'c'] };
  assert.deepStrictEqual(
    plan({
      disconnect: [
        ['c', 'zz'],
        ['b', 'b'],
      ],
    }),
    was,
  );
  assert.deepStrictEqual(plan({}), was, 'no list changes nothing');
});

await c.check('a wire taken off and drawn between the same two cards is the one she drew', () => {
  const b = lists();
  const reply = parseReply({ disconnect: [['a', 'b']], connect: [{ a: 'a', b: 'b', kind: 'flow' }] });
  planBoard(b, { reply, q: '', ctx: { asked: false, used: [], sees }, pictures: [], template: null, notes: [] }, view);
  const between = b.wires.filter(w => w.a === 'a' && w.b === 'b');
  assert.strictEqual(between.length, 1, 'one wire goes that way');
  assert.ok(
    b.wires.some(w => w.id === 'ba'),
    'and the one back is as it was',
  );
  assert.strictEqual(between[0]?.kind, 'flow');
  assert.strictEqual(between[0]?.label, undefined, 'the old wire’s words went with it');
});

await c.check('it lands on the board as planned and Undo puts the wire back, with both cards there throughout', () => {
  const board = lists();
  const planned = lists();
  planBoard(
    planned,
    {
      reply: { disconnect: [['a', 'b']] },
      q: '',
      ctx: { asked: false, used: [], sees },
      pictures: [],
      template: null,
      notes: [],
    },
    view,
  );
  const record = recordOf(listsOf(board), planned);
  assert.deepStrictEqual(
    record.wires.map(d => [d.id, d.was !== null, d.now !== null]),
    [['ab', true, false]],
    'the plan changes one wire, which it takes off',
  );
  const done = planDo(record, board, new Set());
  assert.deepStrictEqual(
    done.lists.wires.map(w => w.id),
    ['ba', 'ac', 'bc'],
    'taken off though both its cards stay',
  );
  assert.deepStrictEqual(
    done.lists.cards.map(x => x.id),
    ['a', 'b', 'c'],
  );
  const back = planUndo(record, done.lists, new Set());
  assert.deepStrictEqual(back.lists.wires.map(w => w.id).toSorted(), ['ab', 'ac', 'ba', 'bc'], 'Undo puts it back');
});

await c.check('a wire that goes with a card the person has changed since still stays', () => {
  const board = lists();
  const planned = lists();
  planned.cards = planned.cards.filter(x => x.id !== 'c');
  planned.wires = planned.wires.filter(w => w.b !== 'c');
  const record = recordOf(listsOf(board), planned);
  const now = lists();
  const c1 = now.cards.find(x => x.id === 'c');
  if (c1?.type === 'note') c1.title = 'changed since';
  const done = planDo(record, now, new Set());
  assert.ok(
    done.lists.cards.some(x => x.id === 'c'),
    'the card they changed stays',
  );
  assert.deepStrictEqual(
    done.lists.wires.map(w => w.id),
    ['ab', 'ba', 'ac', 'bc'],
    'with the wires that joined it',
  );
});

await c.check(
  'what she did is told: a wire taken off on its own is a line, and one that went with a card is not',
  () => {
    const lines = (reply: MyraReply) => {
      const planned = lists();
      planBoard(
        planned,
        { reply, q: '', ctx: { asked: false, used: [], sees }, pictures: [], template: null, notes: [] },
        view,
      );
      const record = recordOf(listsOf(lists()), planned);
      return summaryLines(record, changeSet(record, { named: new Set(), skipped: [] }));
    };
    assert.deepStrictEqual(lines({ disconnect: [['a', 'b']] }), ['− 1 wire taken off']);
    assert.deepStrictEqual(
      lines({
        disconnect: [
          ['a', 'b'],
          ['a', 'c'],
        ],
        connect: [{ a: 'b', b: 'c', kind: 'flow' }],
      }),
      ['+ 1 wire', '− 2 wires taken off'],
    );
    assert.deepStrictEqual(lines({ remove: ['c'] }), ['− 1 note removed'], 'the wires of a card that goes are its own');
  },
);

c.done();
console.log('REPLY DISCONNECT OK');
