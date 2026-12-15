// A board, a template, a copy and the library, read and written back by this build, keep the fields it doesn't know and
// the values of known fields that only a newer build knows. Plain Node: the shared readers and writers, no window.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { parseBoard, parseLibrary, readCards } from '../src/shared/model.ts';
import { readWires } from '../src/shared/readWires.ts';
import { storedBoard, storedLibrary } from '../src/shared/stored.ts';
import { checks } from './support/checks.ts';
import { lostFromBoard, lostFromCards, STRAY, strayBoard } from './support/strayBoard.ts';

const c = checks();
const again = (x: unknown): unknown => JSON.parse(JSON.stringify(x));

await c.check('a board read and written keeps them', () => {
  const read = parseBoard(again(strayBoard('b', { dir: 'prototypes/checkout' })));
  assert(read);
  assert.deepStrictEqual(lostFromBoard(again(storedBoard(read)), true), []);
  assert.strictEqual(
    read.cards?.find(c => c.type === 'doc')?.role,
    undefined,
    'a role this build can’t read isn’t one here',
  );
  assert.strictEqual(
    read.kind === 'prototype' && read.proto.stack,
    'react',
    'and a stack it can’t read stands as React',
  );
});

await c.check('cards read from a template or a copy keep them', () => {
  assert.deepStrictEqual(
    lostFromCards(again(storedBoard({ cards: readCards(again(strayBoard().cards), BOARD_FORMAT) }).cards)),
    [],
  );
});

await c.check('a wire read sets its arrow aside', () => {
  const [w] = readWires(again(strayBoard().wires));
  assert.strictEqual(w?.arrow, undefined);
  assert.deepStrictEqual(again(w?.newer), { arrow: { was: 'start' } });
  const arrows = readWires([true, false, 'both', 7].map((arrow, i) => ({ id: `w${i}`, a: 'a', b: 'b', arrow })));
  assert.deepStrictEqual(
    arrows.map(w => [w.arrow, w.newer]),
    [
      [true, undefined],
      [false, undefined],
      ['both', undefined],
      [undefined, undefined],
    ],
    'the arrows it knows stay, and one that isn’t words goes',
  );
});

await c.check('the library keeps them', () => {
  const lib = {
    stray: STRAY,
    projects: [{ id: 'p', name: 'P', stray: STRAY }],
    folders: [{ id: 'f', name: 'F', stray: STRAY, kind: 'future' }],
    order: { f: ['b'] },
  };
  assert.deepStrictEqual(again(storedLibrary(parseLibrary(again(lib)), lib)), lib);
});

c.done();
