// A board as facts and back (#518): every fixture board, each kind of card among them, comes back the same, so the
// merge built on facts loses nothing of a board it doesn't change; and edits made to facts they weren't made from, as
// an older undo step takes them, leave no item half there. Plain Node.
import assert from 'node:assert';
import { applyEdits, boardOf, editsBetween, factsOf } from '../src/shared/boardEdits.ts';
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

c.done();
