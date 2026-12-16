// A board as facts and back (#518): every fixture board, each kind of card among them, comes back the same, so the
// merge built on facts loses nothing of a board it doesn't change; and edits made to facts they weren't made from, as
// an older undo step takes them, leave no item half there. Plain Node.
import assert from 'node:assert';
import { applyEdits, boardOf, editBoard, editsBetween, factsOf } from '../src/shared/boardEdits.ts';
import { keepOrder } from '../src/shared/orderOnBoard.ts';
import * as fixtures from './fixtures/boards.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('every fixture board comes back the same from its facts', () => {
  for (const make of Object.values(fixtures)) {
    if (typeof make !== 'function') continue;
    const b = JSON.parse(JSON.stringify(make()));
    keepOrder(b);
    assert.deepStrictEqual(boardOf(factsOf(b)), b, make.name);
  }
});

const list = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  type: 'checklist',
  ord: 'a1',
  items: [{ id: 'i1', t: 'one', ord: 'a0' }],
  ...more,
});
const board = (cards: Record<string, unknown>[]) => ({ id: 'b', name: 'B', cards, wires: [], tray: [] });

await c.check('an edit to a card that isn’t there, or to its insides, adds nothing', () => {
  const was = board([list('a')]),
    now = board([
      list('a'),
      list('b', {
        title: 'New',
        items: [
          { id: 'i1', t: 'one', ord: 'a0' },
          { id: 'i2', t: 'two', ord: 'a1' },
        ],
      }),
    ]);
  const fieldsOnly = editsBetween(factsOf(was), factsOf(now)).filter(e => e.path.length > 2 || e.path[0] === 'board');
  assert.deepStrictEqual(boardOf(applyEdits(factsOf(was), fieldsOnly)), was);
});

await c.check('a card taken away goes whole, with fields and items the edits don’t name', () => {
  const was = board([list('a'), list('b')]),
    now = board([list('a')]);
  const older = board([
    list('a'),
    list('b', {
      title: 'An older title',
      items: [
        { id: 'i1', t: 'one', ord: 'a0' },
        { id: 'i9', t: 'older', ord: 'a5' },
      ],
    }),
  ]);
  assert.deepStrictEqual(boardOf(applyEdits(factsOf(older), editsBetween(factsOf(was), factsOf(now)))), now);
});

// a few random changes to a copy of a fixture board, as another computer might make
let seed = 11;
const rand = (n: number) => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return Math.floor(seed / 65536) % n;
};
function changed(b: Record<string, unknown>) {
  const out = structuredClone(b),
    cards = Array.isArray(out.cards) ? out.cards : [];
  for (let i = 0, n = 1 + rand(5); i < n; i++) {
    const pick = cards[rand(cards.length)];
    const roll = rand(6);
    if (roll === 0 && pick) pick.text = `changed ${rand(9)}`;
    else if (roll === 1 && pick) cards.splice(rand(cards.length), 0, cards.splice(cards.indexOf(pick), 1)[0]);
    else if (roll === 2 && pick) cards.splice(cards.indexOf(pick), 1);
    else if (roll === 3) cards.push({ id: `new${i}${rand(99)}`, type: 'note', x: 0, y: 0, w: 9, h: 9, ord: 'a4' });
    else if (roll === 4 && pick)
      out.tray = [...(Array.isArray(out.tray) ? out.tray : []), cards.splice(cards.indexOf(pick), 1)[0]];
    else out.name = `renamed ${rand(3)}`;
  }
  keepOrder(out);
  return out;
}

await c.check('editing only the cards the edits touch gives the board that rebuilding it all does', () => {
  for (const make of Object.values(fixtures)) {
    if (typeof make !== 'function') continue;
    const b = JSON.parse(JSON.stringify(make()));
    keepOrder(b);
    for (let run = 0; run < 40; run++) {
      const edits = editsBetween(factsOf(b), factsOf(changed(b)));
      assert.deepStrictEqual(editBoard(b, edits), boardOf(applyEdits(factsOf(b), edits)), `${make.name} run ${run}`);
    }
  }
});

c.done();
