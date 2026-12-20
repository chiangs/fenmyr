// Tests with no app that the room the words on a wire need widens the gaps between a flow's columns and a tree's levels (#464):
// only the gaps the wire spans, a wire that skips some shares what it needs between them, and a dotted line in a tree that
// places no card still gets its room.
import assert from 'node:assert';
import { type Edge, layoutChart, type Shape } from '../src/shared/chartLayout.ts';
import { boxes, type Spots, size, spot } from './support/chartCases.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('in a flow the room a wire’s words need widens the gaps it spans', () => {
  const cards = boxes('A B C D');
  const run = (room: Partial<Record<string, number>>, shape: Shape = 'flow') =>
    layoutChart(
      cards,
      ['A>B', 'B>C', 'B>D', 'A>C'].map(t => ({ a: t[0] ?? '', b: t[2] ?? '', ...(room[t] ? { room: room[t] } : {}) })),
      shape,
    );
  const near = (spots: Spots, from: string, to: string) =>
    spot(spots, to).x - (spot(spots, from).x + size({ name: '', boxes: cards, edges: [] }, from).w);
  const plain = run({});
  assert.strictEqual(near(plain, 'A', 'B'), 100, 'without room the gap between columns is as it was');
  // the words on B>D need 320 px: the gap after B's column, and no other, widens to it
  const wide = run({ 'B>D': 320 });
  assert.ok(near(wide, 'B', 'D') >= 320, `B>D has ${near(wide, 'B', 'D')} px, not 320`);
  assert.ok(near(wide, 'B', 'C') >= 320, 'and so has B>C, in the same gap');
  assert.strictEqual(near(wide, 'A', 'B'), 100, 'the gap before it is not widened');
  // A>C skips B's column: its words may take the room across both gaps and the column between
  const skip = run({ 'A>C': 800 });
  assert.ok(near(skip, 'A', 'C') >= 800, `A>C has ${near(skip, 'A', 'C')} px, not 800`);
  assert.ok(near(skip, 'A', 'B') > 100 && near(skip, 'B', 'C') > 100, 'shared by the two gaps');
  for (const s of [wide, skip])
    assert.strictEqual(Math.min(...[...s.values()].map(p => p.x)), 0, 'the block starts at 0');
});

await c.check('in a tree the room a wire’s words need widens the gap between the levels it spans, and no other', () => {
  const cards = boxes('A B C D E');
  const wires = (room: Partial<Record<string, number>>, extra: Edge[] = []) =>
    ['A>B', 'A>C', 'B>D', 'D>E']
      .map(t => ({ a: t[0] ?? '', b: t[2] ?? '', ...(room[t] ? { room: room[t] } : {}) }))
      .concat(extra);
  const run = (room: Partial<Record<string, number>>, extra: Edge[] = []) =>
    layoutChart(cards, wires(room, extra), 'tree');
  // from the bottom of one card to the top of the other, 140 px being a card's height
  const below = (spots: Spots, from: string, to: string) => spot(spots, to).y - (spot(spots, from).y + 140);
  const plain = run({});
  assert.strictEqual(below(plain, 'A', 'B'), 120, 'without room a level is where it was');
  // the words on A>B need 320 px: the gap under A's level, and no other, widens to it
  const wide = run({ 'A>B': 320 });
  assert.strictEqual(below(wide, 'A', 'B'), 320, 'A>B has room');
  assert.strictEqual(below(wide, 'A', 'C'), 320, 'and so has A>C, in the same gap');
  assert.strictEqual(below(wide, 'B', 'D'), 120, 'the gap under it is not widened');
  assert.deepStrictEqual(
    [...wide].map(([id, p]) => [id, p.x]),
    [...plain].map(([id, p]) => [id, p.x]),
    'nothing moves across, only down',
  );
  // B>D and D>E are two levels deeper: their words widen the gap each spans
  const deep = run({ 'D>E': 500 });
  assert.strictEqual(below(deep, 'D', 'E'), 500, 'a gap further down');
  assert.strictEqual(below(deep, 'A', 'B'), 120, 'and not the one above it');
  // a wire that skips a level shares what it needs between the gaps it spans, and the level between
  const skip = run({}, [{ a: 'A', b: 'D', room: 900 }]);
  assert.ok(below(skip, 'A', 'D') >= 900 - 140, 'A>D has its room across both gaps and the level between');
  // a dotted line that places no card, to a card that has a parent already, widens the gap but changes no parent
  const dotted = run({}, [{ a: 'C', b: 'D', room: 400, loose: true }]);
  assert.strictEqual(below(dotted, 'C', 'D'), 400, 'a loose wire has its room too');
  assert.deepStrictEqual(
    [...dotted].map(([id, p]) => [id, p.x]),
    [...plain].map(([id, p]) => [id, p.x]),
    'and the cards stay where they were across',
  );
  // a loose wire to a card nothing else is wired to has no level to widen
  const alone = layoutChart(
    [...cards, ...boxes('F')],
    [...wires({}), { a: 'C', b: 'F', room: 900, loose: true }],
    'tree',
  );
  assert.strictEqual(below(alone, 'C', 'D'), 120, 'the gap is as it was');
});

c.done();
