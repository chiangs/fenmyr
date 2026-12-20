// The swim lanes visual state draws the board as it was only for the throw a base from before lanes has (#464); any other
// throw fails it, so a branch that throws on her chart cannot pass by drawing the old board. In Node: no window.
import assert from 'node:assert';
import { onlyBaseGap } from '../tools/visual-chart.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('the throw of a base from before lanes passes, as playwright words it', () => {
  assert.doesNotThrow(() =>
    onlyBaseGap(
      new Error("page.evaluate: TypeError: Cannot read properties of undefined (reading 'flatMap')\n    at x"),
    ),
  );
});

await c.check('any other throw, and one that is no error, is thrown again', () => {
  const broken = new Error("page.evaluate: TypeError: Cannot read properties of undefined (reading 'w')");
  assert.throws(() => onlyBaseGap(broken), broken);
  assert.throws(() => onlyBaseGap('boom'), /boom/);
});

c.done();
console.log('VISUAL CHART OK');
