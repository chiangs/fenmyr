// src/board.json is the board as a process build was sent it, and the kit reads it where it enters. A good one comes back
// as it was, with each card's own words kept beside its id, type, section and wires, and each way a board can fail to be
// one is refused: not a version 1, no list of cards, a card without an id or a type, a section that isn't an id, wires
// that aren't a list, and a wire with no card to go to, an arrow the builder isn't told of, a label that isn't words or an
// optional that isn't true.
import assert from 'node:assert';
import { readBoardBrief } from '../src/kit/process/engine/board.ts';
import type { Card, Wire } from '../src/shared/model.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { checks } from './support/checks.ts';

const c = checks();

// what the page briefs: a section, a note in it with two wires and a checklist with none
const sent = {
  v: 1,
  cards: [
    { id: 'lane', type: 'section', name: 'Priya, Manager' },
    {
      id: 'approve',
      type: 'note',
      title: 'Manager approves',
      in: 'lane',
      wires: [
        { to: 'pay', arrow: 'end', label: 'Approve' },
        { to: 'paid', arrow: 'both', label: 'Skip', optional: true },
        { to: 'lane', arrow: 'none' },
        { to: 'check', arrow: 'start', kind: 'hierarchy' },
        { to: 'pay', arrow: 'end', kind: 'flow' },
      ],
    },
    { id: 'todo', type: 'checklist', title: 'Before paying', items: [{ t: 'Receipt', done: true }] },
  ],
};
const withCard = (card: unknown) => ({ v: 1, cards: [sent.cards[0], card] });
const withWire = (wire: unknown) => withCard({ id: 'n', type: 'note', wires: [wire] });

await c.check('a board as it was sent is read as it was', () => {
  assert.deepStrictEqual(readBoardBrief(JSON.parse(JSON.stringify(sent))), sent);
});

await c.check('no cards is a board too, and the order of the cards is kept', () => {
  assert.deepStrictEqual(readBoardBrief({ v: 1, cards: [] }), { v: 1, cards: [] });
  const order = readBoardBrief({ v: 1, cards: [...sent.cards].reverse() });
  assert.deepStrictEqual(
    order?.cards.map(card => card.id),
    ['todo', 'approve', 'lane'],
  );
});

await c.check('what is not a board is refused', () => {
  for (const [what, x] of [
    ['nothing', undefined],
    ['null', null],
    ['text', 'a board'],
    ['a list', [sent]],
    ['no version', { cards: [] }],
    ['another version', { v: 2, cards: [] }],
    ['the version as text', { v: '1', cards: [] }],
    ['no cards', { v: 1 }],
    ['cards that are not a list', { v: 1, cards: sent.cards[0] }],
  ] as const)
    assert.strictEqual(readBoardBrief(x), null, what);
});

await c.check('a card without its id and type, or with a bad section, is refused', () => {
  for (const [what, card] of [
    ['not an object', 'n1'],
    ['a list', [{ id: 'n', type: 'note' }]],
    ['no id', { type: 'note' }],
    ['an id that is not text', { id: 4, type: 'note' }],
    ['an empty id', { id: '', type: 'note' }],
    ['no type', { id: 'n' }],
    ['a type that is not text', { id: 'n', type: 3 }],
    ['a section that is not text', { id: 'n', type: 'note', in: 7 }],
    ['an empty section', { id: 'n', type: 'note', in: '' }],
    ['wires that are not a list', { id: 'n', type: 'note', wires: { to: 'a', arrow: 'end' } }],
  ] as const)
    assert.strictEqual(readBoardBrief(withCard(card)), null, what);
});

await c.check('a wire with no card to go to, an unknown arrow, a bad label or optional is refused', () => {
  for (const [what, wire] of [
    ['not an object', 'pay'],
    ['no card to go to', { arrow: 'end' }],
    ['a card that is not text', { to: 4, arrow: 'end' }],
    ['no arrow', { to: 'pay' }],
    ['an arrow of true, as the board stores it', { to: 'pay', arrow: true }],
    ['an arrow it is not told of', { to: 'pay', arrow: 'sideways' }],
    ['a kind it is not told of', { to: 'pay', arrow: 'end', kind: 'loop' }],
    ['a label that is not text', { to: 'pay', arrow: 'end', label: 3 }],
    ['an optional of false', { to: 'pay', arrow: 'end', optional: false }],
    ['an optional that is not true', { to: 'pay', arrow: 'end', optional: 'yes' }],
  ] as const)
    assert.strictEqual(readBoardBrief(withWire(wire)), null, what);
});

await c.check('one bad card refuses the board, since what it was sent is then not what it says', () => {
  assert.strictEqual(readBoardBrief(withCard({ id: 'n' })), null);
  assert.notStrictEqual(readBoardBrief(withCard({ id: 'n', type: 'note' })), null);
});

// The page's brief and the kit's reader are written apart, so a board the page sends must be one the kit reads: a process
// build whose brief the kit refused would fail before it ran.
await c.check('what the page sends for a board with lanes and every kind of wire is a board the kit reads', () => {
  const base = { w: 120, h: 60, r: 0, color: 'white' };
  const note = (id: string, x: number, y: number): Card => ({ ...base, id, type: 'note', x, y, title: id });
  const lane: Card = { ...base, id: 'lane', type: 'section', x: 0, y: 0, w: 600, h: 300, name: 'Priya' };
  const wires: Wire[] = [
    { id: 'w1', a: 'a', b: 'b', arrow: true, kind: 'flow' },
    { id: 'w2', a: 'c', b: 'a', arrow: true, kind: 'hierarchy', angled: true },
    { id: 'w3', a: 'b', b: 'c', dash: true, label: 'maybe' },
  ];
  const board = { cards: [lane, note('a', 20, 20), note('b', 300, 20), note('c', 20, 200)], wires };
  const { briefs } = buildBriefs(board, new Set(), false);
  const brief = readBoardBrief({ v: 1, cards: briefs.map(b => JSON.parse(b.text)) });
  assert.notStrictEqual(brief, null, `the kit reads it: ${briefs.map(b => b.text).join('\n')}`);
  assert.ok(
    brief?.cards.some(x => x.wires?.some(w => w.kind === 'hierarchy')),
    'with its hierarchy wire kept',
  );
});

c.done();
console.log('BOARD BRIEF OK');
