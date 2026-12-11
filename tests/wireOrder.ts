// A card's wires are listed in the order of where their other cards sit, top to bottom and then left to right, so an org
// chart's children read left to right and a decision's branches top to bottom. No app runs here: the order is one pure
// function that touches neither the wires nor the board.
import assert from 'node:assert';
import { inBranchOrder } from '../src/shared/wireOrder.ts';
import { checks } from './support/checks.ts';

const c = checks();
const wire = (a: string, b: string) => ({ a, b });
const at = (places: Record<string, [number, number]>) => (id: string) => {
  const p = places[id];
  return p && { x: p[0], y: p[1] };
};
const ends = (wires: readonly { a: string; b: string }[]) => wires.map(w => `${w.a}>${w.b}`);

await c.check('an org chart’s three children in a row come back left to right', () => {
  const given = [wire('boss', 'C'), wire('boss', 'A'), wire('boss', 'B')];
  const placeOf = at({ A: [0, 300], B: [260, 300], C: [520, 300] });
  assert.deepStrictEqual(ends(inBranchOrder(given, placeOf)), ['boss>A', 'boss>B', 'boss>C']);
});

await c.check('a decision’s three branches stacked vertically come back top to bottom', () => {
  const given = [wire('ok?', 'maybe'), wire('ok?', 'no'), wire('ok?', 'yes')];
  const placeOf = at({ yes: [400, 0], maybe: [400, 200], no: [400, 400] });
  assert.deepStrictEqual(ends(inBranchOrder(given, placeOf)), ['ok?>yes', 'ok?>maybe', 'ok?>no']);
});

await c.check('tops 15 px apart are one row, ordered left to right, and 21 px apart are two', () => {
  const given = [wire('p', 'right'), wire('p', 'left')];
  assert.deepStrictEqual(
    ends(inBranchOrder(given, at({ left: [0, 115], right: [260, 100] }))),
    ['p>left', 'p>right'],
    'the left card sits lower by 15 px, and still comes first',
  );
  assert.deepStrictEqual(
    ends(inBranchOrder(given, at({ left: [0, 121], right: [260, 100] }))),
    ['p>right', 'p>left'],
    'lower by 21 px is the next row, so the one above comes first',
  );
});

await c.check('a row is measured from its first card, so a slope does not chain rows together', () => {
  const given = [wire('p', 'c'), wire('p', 'b'), wire('p', 'a')];
  const placeOf = at({ a: [300, 0], b: [200, 15], c: [100, 30] });
  assert.deepStrictEqual(
    ends(inBranchOrder(given, placeOf)),
    ['p>b', 'p>a', 'p>c'],
    'a and b share a row, and c, 30 px below a, is the next row though it is only 15 px below b',
  );
});

await c.check('two sources interleaved keep the order they first appear in', () => {
  const given = [wire('B', 'b2'), wire('A', 'a2'), wire('B', 'b1'), wire('A', 'a1')];
  const placeOf = at({ a1: [0, 0], a2: [200, 0], b1: [0, 0], b2: [200, 0] });
  assert.deepStrictEqual(ends(inBranchOrder(given, placeOf)), ['B>b1', 'B>b2', 'A>a1', 'A>a2']);
});

await c.check('a wire to a card with no place comes after its placed siblings, in its own order', () => {
  const given = [wire('p', 'lost1'), wire('p', 'right'), wire('p', 'lost2'), wire('p', 'left')];
  const placeOf = at({ left: [0, 0], right: [260, 0] });
  assert.deepStrictEqual(ends(inBranchOrder(given, placeOf)), ['p>left', 'p>right', 'p>lost1', 'p>lost2']);
});

await c.check('cards that tie keep the order the wires were given in', () => {
  const given = [wire('p', 'x'), wire('p', 'y'), wire('p', 'z')];
  const placeOf = at({ x: [100, 50], y: [100, 50], z: [100, 50] });
  assert.deepStrictEqual(ends(inBranchOrder(given, placeOf)), ['p>x', 'p>y', 'p>z']);
});

await c.check('it changes neither the wires it is given nor their entries', () => {
  const given = [
    { ...wire('p', 'B'), id: 'w1' },
    { ...wire('p', 'A'), id: 'w2' },
  ];
  const before = JSON.stringify(given);
  const out = inBranchOrder(given, at({ A: [0, 0], B: [260, 0] }));
  assert.strictEqual(JSON.stringify(given), before, 'the list and its wires are as they were');
  assert.deepStrictEqual(
    out.map(w => w.id),
    ['w2', 'w1'],
    'and what comes back is the same wires, not copies',
  );
  assert.strictEqual(out[0], given[1]);
});

c.done();
console.log('WIRE ORDER OK');
