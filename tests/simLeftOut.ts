// The line Simulate shows on what the model leaves out, with no app: built from the table of what is left, each item keeps
// its words when others come off it, an item with an "and" of its own stays apart from the next, and with nothing left
// there is no line. Where it is drawn is in processSimulate.ts.
import assert from 'node:assert';
import { LEFT_OUT, leftOutLine } from '../src/kit/process/engine/leftOut.ts';
import { checks } from './support/checks.ts';

const without = (...ids: string[]) => LEFT_OUT.filter(i => !ids.includes(i.id));
const c = checks();

await c.check('every item left out is on the line', () => {
  assert.equal(leftOutLine(), 'This model leaves out people’s other work, nights and weekends, and how times vary.');
  assert.equal(leftOutLine(LEFT_OUT), leftOutLine());
});

await c.check('an item that comes off the table comes off the line', () => {
  assert.equal(leftOutLine(without('busy')), 'This model leaves out nights and weekends, and how times vary.');
  assert.equal(leftOutLine(without('varies')), 'This model leaves out people’s other work, and nights and weekends.');
  assert.equal(leftOutLine(without('busy', 'varies')), 'This model leaves out nights and weekends.');
});

await c.check('with nothing left out there is no line', () => {
  assert.equal(leftOutLine([]), undefined);
});

await c.check('each item has an id of its own and words', () => {
  assert.equal(new Set(LEFT_OUT.map(i => i.id)).size, LEFT_OUT.length);
  assert.ok(LEFT_OUT.every(i => i.words.trim() !== ''));
});

c.done();
console.log('SIM LEFT OUT OK');
