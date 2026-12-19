// The line Simulate shows on what the model leaves out, with no app: built from the table of what is left, each item keeps
// its words when others come off it, and with nothing left there is no line. Where it is drawn is in processSimulate.ts.
import assert from 'node:assert';
import { LEFT_OUT, leftOutLine } from '../src/kit/process/engine/leftOut.ts';
import { checks } from './support/checks.ts';

const without = (...ids: string[]) => LEFT_OUT.filter(i => !ids.includes(i.id));
const c = checks();

await c.check('every item left out is on the line', () => {
  assert.equal(leftOutLine(), 'This model leaves out people’s other work.');
  assert.equal(leftOutLine(LEFT_OUT), leftOutLine());
});

await c.check('an item that comes off the table comes off the line', () => {
  assert.equal(leftOutLine(without('busy')), undefined);
  assert.equal(
    leftOutLine([...LEFT_OUT, { id: 'hours', words: 'working hours' }, { id: 'more', words: 'priorities' }]),
    'This model leaves out people’s other work, working hours and priorities.',
  );
});

await c.check('with nothing left out there is no line', () => {
  assert.equal(leftOutLine([]), undefined);
});

await c.check('a step’s time varies now, so the line no longer says times are left out', () => {
  assert.ok(!(leftOutLine() ?? '').includes('vary'));
});

await c.check('people work their hours now, so the line no longer says working hours are left out', () => {
  assert.ok(!(leftOutLine() ?? '').includes('hours'));
});

await c.check('each item has an id of its own and words', () => {
  assert.equal(new Set(LEFT_OUT.map(i => i.id)).size, LEFT_OUT.length);
  assert.ok(LEFT_OUT.every(i => i.words.trim() !== ''));
});

c.done();
console.log('SIM LEFT OUT OK');
