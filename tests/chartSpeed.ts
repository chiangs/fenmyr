// Tests with no app that a long chain, a star and a graph of 400 cards and 4000 wires are laid out in a flow and a tree
// in the time a screen can wait: the walk, the waypoints and the ordering all grow with the size of the chart, not its square.
import assert from 'node:assert';
import { layoutChart } from '../src/shared/chartLayout.ts';
import { random, SHAPES } from './support/chartCases.ts';
import { checks } from './support/checks.ts';

const c = checks();
const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, w: 240, h: 140 }));
// the least of a few runs, so a busy machine does not fail what is fast when it is left alone
function fastest(run: () => void, tries = 5) {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < tries; i++) {
    const t = performance.now();
    run();
    best = Math.min(best, performance.now() - t);
  }
  return best;
}
// well over what each takes (about 20 ms for the busiest), and under what a waypoint for every wire to every column costs
const LIMIT_MS = 60;

await c.check('a long chain neither overflows the stack nor takes long', () => {
  const list = cards(3000);
  const wires = list.slice(1).map((b, i) => ({ a: list[i]?.id ?? '', b: b.id }));
  for (const shape of SHAPES) {
    const t = Date.now();
    const spots = layoutChart(list, wires, shape);
    assert.strictEqual(spots.size, list.length);
    assert.ok(Date.now() - t < 5000, `${shape} took ${Date.now() - t} ms`);
  }
});

await c.check('a star of 500 cards takes little time', () => {
  const list = cards(500);
  const wires = list.slice(1).map(b => ({ a: 'n0', b: b.id }));
  for (const shape of SHAPES) {
    const ms = fastest(() => assert.strictEqual(layoutChart(list, wires, shape).size, list.length));
    assert.ok(ms < LIMIT_MS, `a star as a ${shape} took ${ms.toFixed(1)} ms`);
  }
});

await c.check('400 cards and 4000 wires take little time', () => {
  const list = cards(400);
  const next = random(3);
  const wires = Array.from({ length: 4000 }, () => {
    const a = Math.floor(next() * list.length),
      b = Math.floor(next() * list.length);
    return { a: `n${Math.min(a, b)}`, b: `n${Math.max(a, b)}` };
  });
  for (const shape of SHAPES) {
    const ms = fastest(() => assert.strictEqual(layoutChart(list, wires, shape).size, list.length));
    assert.ok(ms < LIMIT_MS, `400 cards as a ${shape} took ${ms.toFixed(1)} ms`);
  }
});

c.done();
