// How CI's test parts are split and predicted (tools/test-parts.ts), and when a run's times are worth refreshing. Plain Node.
import assert from 'node:assert';
import { ciSplit, drift, runsAlone, split, timesFrom } from '../tools/test-parts.ts';
import { checks } from './support/checks.ts';

const c = checks();
// planGlide runs alone after the others; the rest share the runner two at a time
const alone = 'tests/planGlide.ts';
const [a, b, d] = ['tests/askFirst.ts', 'tests/boardFormat.ts', 'tests/barPlace.ts'];
const seconds = (parts: { seconds: number }[]) => parts.map(p => p.seconds);

await c.check('the files the example uses run alone or share as it says', () => {
  assert.deepStrictEqual([alone, a, b, d].map(runsAlone), [true, false, false, false]);
});

await c.check('a file that runs alone costs its part its whole time, one that shares half', () => {
  const parts = split([alone, a, b], 2, 2, { [alone]: 60, [a]: 60, [b]: 60 });
  assert.deepStrictEqual(seconds(parts), [60, 60]);
  assert.deepStrictEqual(
    parts.map(p => p.tests),
    [[alone], [a, b]],
  );
});

await c.check('one file at a time, every file costs its whole time', () => {
  assert.deepStrictEqual(seconds(split([alone, a, b], 3, 1, { [alone]: 60, [a]: 60, [b]: 60 })), [60, 60, 60]);
});

await c.check('a file with no time counts as the median of the others', () => {
  const parts = split([a, b, d], 1, 1, { [a]: 10, [b]: 30 });
  assert.deepStrictEqual(seconds(parts), [70]);
});

await c.check("a run's times replace the recorded ones, and a test that is gone loses its time", () => {
  const log = 'x\ntests/askFirst.ts passed in 4.5s\ntests/gone.ts passed in 9s\ntests/barPlace.ts failed in 3s\n';
  assert.deepStrictEqual(timesFrom(log, [a, d], { [a]: 1, [d]: 2, 'tests/old.ts': 3 }), { [d]: 2, [a]: 4.5 });
});

await c.check('the same times again are no reason to refresh', () => {
  const times = { [alone]: 60, [a]: 60, [b]: 60, [d]: 60 };
  const found = drift([alone, a, b, d], 2, 2, times, times);
  assert.deepStrictEqual([found.predicted, found.actual, found.refreshed, found.refresh], [90, 90, 90, false]);
});

await c.check('a part more than 10% off its prediction is', () => {
  const old = { [alone]: 60, [a]: 60, [b]: 60, [d]: 60 };
  const found = drift([alone, a, b, d], 2, 2, old, { ...old, [b]: 90 });
  assert.deepStrictEqual([found.predicted, found.actual, found.refresh], [90, 105, true]);
  const near = drift([alone, a, b, d], 2, 2, old, { ...old, [b]: 70 });
  assert.deepStrictEqual([near.actual, near.refresh], [95, false], '5 s on 90 is within 10%');
});

await c.check('so is a test the run timed that had no time', () => {
  const old = { [alone]: 60, [a]: 60, [b]: 60 };
  const found = drift([alone, a, b, d], 2, 2, old, { ...old, [d]: 60 });
  assert.deepStrictEqual([found.timed, found.refresh], [[d], true]);
});

await c.check("ci.yml's test job gives the parts and the files at a time", () => {
  const job = (part: string, run: string) =>
    `jobs:\n  checks:\n    steps: []\n  test:\n    strategy:\n      matrix:\n${part}\n    steps:\n${run}\n  plan:\n        part: [1]\n`;
  const line = '      - run: node tools/run-tests.ts --jobs 2 --shard "$PART"';
  assert.deepStrictEqual(ciSplit(job('        part: [1, 2, 3]', line)), { count: 3, jobs: 2 });
  assert.throws(() => ciSplit(job('        part: [1, 2, 3]', '      - run: true')), /--jobs n --shard/);
  const real = ciSplit();
  assert.ok(real.count >= 1 && real.jobs >= 1, `the real ci.yml reads as ${JSON.stringify(real)}`);
});

c.done();
