// The luck a simulation's made cases have, which stays the same: a draw is a number from 0 up to but not including 1 that is
// the same every time it is asked for the same run, case and question, is spread evenly, and has no pattern across
// neighbouring cases, runs or questions. No app runs.
import assert from 'node:assert';
import { draw } from '../src/kit/process/engine/luck.ts';
import { checks } from './support/checks.ts';

const c = checks();

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const correlation = (xs: number[], ys: number[]) => {
  const [mx, my] = [mean(xs), mean(ys)];
  const cross = mean(xs.map((x, i) => (x - mx) * ((ys[i] ?? 0) - my)));
  return cross / Math.sqrt(mean(xs.map(x => (x - mx) ** 2)) * mean(ys.map(y => (y - my) ** 2)));
};
await c.check('a draw is even, from 0 up to 1, and the same every time', () => {
  const buckets = new Array<number>(20).fill(0);
  for (let n = 1; n <= 100000; n++) {
    const u = draw(1, n, 'start');
    assert.ok(u >= 0 && u < 1, `${u} is from 0 up to 1`);
    const i = Math.floor(u * 20);
    buckets[i] = (buckets[i] ?? 0) + 1;
  }
  for (const [i, count] of buckets.entries())
    assert.ok(Math.abs(count - 5000) < 350, `bucket ${i} has ${count} of 5000`);
  assert.equal(draw(3, 7, 'field:amount'), draw(3, 7, 'field:amount'));
});

await c.check('the draws of neighbouring cases, runs and questions are unrelated', () => {
  const row = (f: (i: number) => number) => Array.from({ length: 20000 }, (_, i) => f(i + 1));
  const base = row(i => draw(1, i, 'start'));
  const related = {
    'the next case': row(i => draw(1, i + 1, 'start')),
    'the next run': row(i => draw(2, i, 'start')),
    'the run before': row(i => draw(0, i, 'start')),
    'another question': row(i => draw(1, i, 'example')),
    'a choice': row(i => draw(1, i, 'choice:review:1')),
    'the next visit': row(i => draw(1, i, 'choice:review:2')),
  };
  for (const [name, other] of Object.entries(related)) {
    assert.ok(Math.abs(correlation(base, other)) < 0.03, `${name} is unrelated: ${correlation(base, other)}`);
    assert.ok(
      base.every((u, i) => u !== other[i]),
      `${name} is never the same draw`,
    );
  }
  assert.notEqual(draw(1, 23, 'start'), draw(12, 3, 'start'), 'the run and the case are told apart');
});

c.done();
