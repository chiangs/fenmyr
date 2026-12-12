// Myra can give a wire that is already on the board new words, and a wire she connects keeps its kind and dash. Her reply's wires list is read where it enters (a field of
// the wrong kind is dropped alone), and planning it finds each wire by the two cards it joins, in either order, sets its
// words trimmed, takes them off when they are empty, and leaves a wire with no words given, a pair that joins nothing and
// a reply with no list as they were, making no wire. In Node: the plan works on a copy of the board's lists.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import type { MyraReply } from '../src/shared/myraReply.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { planBoard } from '../src/web/myra/plan.ts';
import { checks } from './support/checks.ts';

const note = (id: string): Card => ({ id, type: 'note', x: 0, y: 0, w: 220, h: 140, title: id });
const lists = () => {
  const wires: Wire[] = [
    { id: 'ab', a: 'a', b: 'b', label: 'over £1,000' },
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
  return b.wires.map(w => [w.id, w.label ?? null]);
};
const c = checks();

await c.check('the list is read, and a field of the wrong kind drops alone', () => {
  const ok = { a: 'a', b: 'b', label: 'new' };
  assert.deepStrictEqual(parseReply({ say: 'x', wires: [ok] }).wires, [ok]);
  for (const odd of ['a', 7, null, {}, [{ a: 'a' }], [{ a: 1, b: 'b' }], [ok, 'x']]) {
    const got = parseReply({ say: 'hi', wires: odd });
    assert.strictEqual(got.say, 'hi', `${JSON.stringify(odd)} leaves the rest of the reply`);
    assert.strictEqual(got.wires, undefined, JSON.stringify(odd));
  }
});

await c.check('a wire is found by its two cards in either order, and takes the new words trimmed', () => {
  const was = [
    ['ab', 'over £1,000'],
    ['ac', null],
    ['bc', 'kept'],
  ];
  assert.deepStrictEqual(plan({ wires: [{ a: 'a', b: 'b', label: '  over £5,000 ' }] }), [
    ['ab', 'over £5,000'],
    ['ac', null],
    ['bc', 'kept'],
  ]);
  assert.deepStrictEqual(plan({ wires: [{ a: 'c', b: 'a', label: 'by Finance' }] }), [
    ['ab', 'over £1,000'],
    ['ac', 'by Finance'],
    ['bc', 'kept'],
  ]);
  assert.deepStrictEqual(plan({}), was, 'no list changes nothing');
});

await c.check('empty words take them off, no words leave them, and a pair that joins nothing makes no wire', () => {
  assert.deepStrictEqual(plan({ wires: [{ a: 'b', b: 'a', label: '   ' }] })[0], ['ab', null]);
  assert.deepStrictEqual(plan({ wires: [{ a: 'a', b: 'b' }] })[0], ['ab', 'over £1,000']);
  const none = plan({
    wires: [
      { a: 'a', b: 'zz', label: 'x' },
      { a: 'c', b: 'b', label: 'back' },
    ],
  });
  assert.strictEqual(none.length, 3, 'no wire was made for a card that is not there');
  assert.deepStrictEqual(none[2], ['bc', 'back'], 'and the one that is there is found');
});

await c.check('a wire she connects keeps its kind and its dash, and takes the look a kind gives it', () => {
  const b = lists();
  const reply = parseReply({
    connect: [
      { a: 'a', b: 'b', kind: 'flow', dash: true },
      { a: 'b', b: 'c', kind: 'hierarchy', arrow: 'end', dash: true },
      { a: 'a', b: 'c', dash: true },
    ],
  });
  planBoard(b, { reply, q: '', ctx: { asked: false, used: [], sees }, pictures: [], template: null, notes: [] }, view);
  const [flow, part, solid] = b.wires.slice(3);
  assert.deepStrictEqual(
    [flow?.kind, flow?.dash, flow?.arrow],
    ['flow', true, true],
    'a dashed flow wire is optional, and has the arrowhead a flow wire gets',
  );
  assert.deepStrictEqual([part?.kind, part?.dash, part?.angled], ['hierarchy', true, true], 'a dashed hierarchy wire');
  assert.deepStrictEqual([solid?.kind, solid?.dash], [undefined, true], 'a dashed wire of no kind stays plain');
});

c.done();
console.log('REPLY WIRES OK');
