import assert from 'node:assert';
import { findJsMotion, MARKER } from '../tools/jsMotion.ts';

const count = (...lines: string[]) => findJsMotion(lines.join('\n'));
const why = `// ${MARKER}: the spring keeps its velocity when a click interrupts it`;

const loop = ['function step(t: number) {', '  move(t);', '  requestAnimationFrame(step);', '}'];
assert.deepStrictEqual(count(...loop), [3], 'a loop that schedules itself is counted at its call');
assert.deepStrictEqual(count(...loop.slice(0, 2), `  ${why}`, ...loop.slice(2)), [], 'a reason above it excuses it');
assert.deepStrictEqual(
  count(...loop.slice(0, 2), `  // ${MARKER}:`, ...loop.slice(2)),
  [4],
  'a comment with no reason excuses nothing',
);
assert.deepStrictEqual(
  count(...loop.slice(0, 2), `  // ${MARKER}`, ...loop.slice(2)),
  [4],
  'nor does one without a colon',
);

assert.deepStrictEqual(
  count('const tick = (t: number) => {', '  move(t);', '  requestAnimationFrame(() => tick(t + 1));', '};'),
  [3],
  'an arrow that calls back into its own function is a loop',
);
assert.deepStrictEqual(
  count('const draw = () => {', '  paint();', '  window.requestAnimationFrame(draw);', '};'),
  [3],
  'window.requestAnimationFrame is the same call',
);

assert.deepStrictEqual(
  count('function place(el: HTMLElement) {', '  requestAnimationFrame(() => measure(el));', '}'),
  [],
  'a one-off frame that waits to measure is not a loop',
);
assert.deepStrictEqual(count('await new Promise(requestAnimationFrame);'), [], 'a promise on one frame is not a loop');
assert.deepStrictEqual(
  count(
    'function start() {',
    '  const loop = (now: number) => {',
    '    draw(now);',
    '    requestAnimationFrame(loop);',
    '  };',
    '  requestAnimationFrame(loop);',
    '}',
  ),
  [4],
  'the call that starts a loop is not counted again',
);

assert.deepStrictEqual(count('el.animate([{ opacity: 0 }, { opacity: 1 }], 200);'), [1], '.animate( is counted');
assert.deepStrictEqual(count(why, 'el.animate([{ opacity: 0 }, { opacity: 1 }], 200);'), [], 'with a reason it is not');
assert.deepStrictEqual(
  count('card', '  .animate(keys, 120)', '  .finished.then(done);'),
  [2],
  'a call in a chain is counted at its own line',
);
assert.deepStrictEqual(
  count('card', `  ${why}`, '  .animate(keys, 120)', '  .finished.then(done);'),
  [],
  'and excused there',
);

assert.deepStrictEqual(
  count('const animate = () => 1;', 'animate();', 'items.map(animateAll);'),
  [],
  'only .animate( counts',
);
