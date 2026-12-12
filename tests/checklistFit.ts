// How tall a to-do list card must be to show its words, worked out without a screen: never shorter than a card drawn in the
// app (the 432 px below was read from one at 240 px wide, with a title of three lines and four items of 3 or 4 lines), and
// not far taller, taller for more or longer items, shorter for a wider card.
import assert from 'node:assert';
import { checklistHeight } from '../src/shared/checklistFit.ts';
import { checks } from './support/checks.ts';

const c = checks();
const title = 'Questions about the time that isn’t on the map';
const items = [
  'Host manager: how long does a request wait for you before you start on it?',
  'Host manager: when IT sends a request back, what is it usually missing?',
  'IT service desk: which details do you ask for that the request form does not have?',
  'Client: is the training link you are sent ever out of date?',
];
const DRAWN = 432;

await c.check('a card drawn in the app at 240 px is no taller than the estimate, and the estimate is close', () => {
  const h = checklistHeight(title, items, 240);
  assert.ok(h >= DRAWN, `${h} shows all of the ${DRAWN} px the words take`);
  assert.ok(h <= DRAWN + 30, `${h} is not far over the ${DRAWN} px`);
});
await c.check('a wider card is shorter, and more or longer items are taller', () => {
  assert.ok(checklistHeight(title, items, 360) < checklistHeight(title, items, 240));
  assert.ok(checklistHeight(title, [...items, 'One more?'], 360) > checklistHeight(title, items, 360));
  assert.ok(checklistHeight(title, [...items, 'x'.repeat(200)], 360) > checklistHeight(title, [...items, 'x'], 360));
  assert.ok(checklistHeight(title, items, 240) > checklistHeight('Short', items, 240), 'a longer title is taller');
});
await c.check('no title and no items is a card of its own, and a name of nothing is no line', () => {
  assert.strictEqual(checklistHeight(undefined, [], 240), 58);
  assert.strictEqual(checklistHeight('', [], 240), 58);
  assert.ok(checklistHeight(undefined, [''], 240) > 58, 'an empty item still takes a line');
});
c.done();
console.log('CHECKLIST FIT OK');
