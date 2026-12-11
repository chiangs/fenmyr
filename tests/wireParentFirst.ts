// A Hierarchy wire is listed parent first, whichever end it was drawn from: the card higher up is the parent, or the one
// further left when their tops are within 20 px, so an arrowhead at the parent reads as 'start'. A Flow or Plain wire, or
// one whose cards have no place, is listed as drawn. No app runs here: it is one pure function.
import assert from 'node:assert';
import type { Wire } from '../src/shared/model.ts';
import { type Heads, type Kind, parentFirst } from '../src/shared/wireKind.ts';
import { checks } from './support/checks.ts';

const c = checks();
const at = (places: Record<string, [number, number]>) => (id: string) => {
  const p = places[id];
  return p && { x: p[0], y: p[1] };
};
const wire = (a: string, b: string, kind: Kind, arrow?: Wire['arrow']): Wire => ({
  id: 'w',
  a,
  b,
  ...(kind === 'plain' ? {} : { kind }),
  ...(arrow === undefined ? {} : { arrow }),
});
const listed = (l: Wire, places: Record<string, [number, number]>): { a: string; b: string; heads: Heads } => {
  const { a, b, heads } = parentFirst(l, at(places));
  return { a, b, heads };
};
// a boss above and a report below, one apart in x
const stacked = { boss: [200, 0], report: [0, 300] } satisfies Record<string, [number, number]>;

await c.check('a Hierarchy wire drawn parent to child comes back unchanged', () => {
  for (const [arrow, heads] of [
    [undefined, 'none'],
    [true, 'end'],
    ['both', 'both'],
  ] as const)
    assert.deepStrictEqual(
      listed(wire('boss', 'report', 'hierarchy', arrow), stacked),
      { a: 'boss', b: 'report', heads },
      `with arrow ${String(arrow)}`,
    );
});

await c.check('one drawn child to parent comes back swapped, an arrowhead at the parent becoming start', () => {
  assert.deepStrictEqual(listed(wire('report', 'boss', 'hierarchy'), stacked), {
    a: 'boss',
    b: 'report',
    heads: 'none',
  });
  assert.deepStrictEqual(listed(wire('report', 'boss', 'hierarchy', true), stacked), {
    a: 'boss',
    b: 'report',
    heads: 'start',
  });
  assert.deepStrictEqual(listed(wire('report', 'boss', 'hierarchy', 'both'), stacked), {
    a: 'boss',
    b: 'report',
    heads: 'both',
  });
});

await c.check('two cards level within 20 px make the left one the parent, and 21 px apart the higher one', () => {
  const level = { left: [0, 115], right: [260, 100] } satisfies Record<string, [number, number]>;
  assert.deepStrictEqual(listed(wire('right', 'left', 'hierarchy', true), level), {
    a: 'left',
    b: 'right',
    heads: 'start',
  });
  assert.deepStrictEqual(listed(wire('left', 'right', 'hierarchy', true), level), {
    a: 'left',
    b: 'right',
    heads: 'end',
  });
  const lower = { left: [0, 121], right: [260, 100] } satisfies Record<string, [number, number]>;
  assert.deepStrictEqual(
    listed(wire('left', 'right', 'hierarchy'), lower),
    { a: 'right', b: 'left', heads: 'none' },
    'the left card is 21 px lower, so the right one, higher up, is the parent',
  );
  assert.deepStrictEqual(
    listed(wire('left', 'right', 'hierarchy'), { left: [0, 0], right: [0, 0] }),
    { a: 'left', b: 'right', heads: 'none' },
    'cards in the same place stay as drawn',
  );
});

await c.check('a Flow or Plain wire drawn upward stays as drawn', () => {
  for (const kind of ['flow', 'plain'] as const)
    assert.deepStrictEqual(
      listed(wire('report', 'boss', kind, true), stacked),
      { a: 'report', b: 'boss', heads: 'end' },
      kind,
    );
  assert.deepStrictEqual(
    listed({ ...wire('report', 'boss', 'plain'), kind: 'sequence' }, stacked),
    { a: 'report', b: 'boss', heads: 'none' },
    'and so does one of a kind this build does not know',
  );
});

await c.check('a card with no place leaves the wire as drawn', () => {
  assert.deepStrictEqual(listed(wire('report', 'boss', 'hierarchy', true), { report: [0, 300] }), {
    a: 'report',
    b: 'boss',
    heads: 'end',
  });
  assert.deepStrictEqual(listed(wire('report', 'boss', 'hierarchy', true), { boss: [200, 0] }), {
    a: 'report',
    b: 'boss',
    heads: 'end',
  });
});

c.done();
console.log('WIRE PARENT FIRST OK');
