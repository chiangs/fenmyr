// A board as facts and back (#518): every fixture board, each kind of card among them, comes back the same, so the
// merge built on facts loses nothing of a board it doesn't change. Plain Node.
import assert from 'node:assert';
import { boardOf, factsOf } from '../src/shared/boardEdits.ts';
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

c.done();
