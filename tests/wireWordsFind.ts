// Find matches the words on a wire. A wire is a hit like a card: it is counted, it is stepped to in reading order among the
// cards, going to it selects the wire (which shows its words whole) and brings it into view, the words of a wire it did not
// match fade as a card does, and what Myra says counts cards and wires apart. Escape leaves the wire selected. The words of
// a wire are matched case-blind and by every word of the query, as a card's are.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { check } from './support/wireKit.ts';

const note = (id: string, x: number, y: number, text: string) => ({
  id,
  type: 'note',
  x,
  y,
  w: 200,
  h: 100,
  r: 0,
  text,
  color: 'butter',
});
const board = {
  id: 'find',
  name: 'Find',
  color: 'sky',
  cards: [
    note('A', 0, 0, 'alpha'),
    note('B', 480, 0, 'beta'),
    note('G', 960, 0, 'zqcard'),
    note('C', 0, 260, 'gamma'),
    // far from the others, and from where the board opens
    note('E', 3000, 1500, 'epsilon'),
    note('F', 3480, 1500, 'phi'),
  ],
  links: [
    { id: 'wnear', a: 'A', b: 'B', bend: 0, label: 'Zqnear approves' },
    { id: 'wfar', a: 'E', b: 'F', bend: 0, label: 'Zqfar' },
    { id: 'wnone', a: 'A', b: 'C', bend: 0, label: 'unrelated' },
    { id: 'wplain', a: 'B', b: 'C', bend: 0 },
  ],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};
const l = await launch({ boards: [board], open: 'find' });
const { page } = l;

// Ctrl+F asks in Myra's chat, and sending it puts up the bar with the answer already in it
async function search(q: string) {
  await page.keyboard.press('Control+f');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);
  await page.fill('#mcInput', `/find ${q}`);
  await page.press('#mcInput', 'Enter');
  await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
  await still(page);
  return where();
}
const where = () =>
  page.evaluate(() => {
    const ids = (sel: string) =>
      [...document.querySelectorAll(sel)].flatMap(e => (e instanceof HTMLElement && e.dataset.id ? e.dataset.id : []));
    const wires = (sel: string) =>
      [...document.querySelectorAll(sel)]
        .flatMap(e => (e instanceof HTMLElement && e.dataset.wire ? e.dataset.wire : []))
        .sort();
    return {
      count: document.getElementById('fbCount')?.textContent ?? '',
      lit: ids('#cards .card:not(.dim)'),
      cur: ids('#cards .card.find-cur'),
      litWires: wires('.wire-label:not(.dim)'),
      selected: wires('.wire-label.on'),
    };
  });
// the next hit, once the bar's count has moved on
async function step(key: string) {
  const was = await page.evaluate(() => document.getElementById('fbCount')?.textContent);
  await page.press('#fbQ', key);
  await page.waitForFunction(was => document.getElementById('fbCount')?.textContent !== was, was);
  await still(page);
  return where();
}
async function leave() {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('findBar')?.checkVisibility());
  await still(page);
}
// whether a wire's words are on the screen, all of them
const shown = (id: string) =>
  page.evaluate(id => {
    const e = document.querySelector(`.wire-label[data-wire="${id}"]`);
    if (!e) return false;
    const r = e.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  }, id);

await check('Find matches a wire’s words, counts it, selects it, and fades the rest', async () => {
  const found = await search('approves');
  assert.strictEqual(found.count, '1 of 1', 'a wire’s words are found');
  assert.deepStrictEqual(found.selected, ['wnear'], 'the wire it is on is selected, so its words show whole');
  assert.deepStrictEqual(found.litWires, ['wnear'], 'it is the only one of the wires’ words left lit');
  assert.deepStrictEqual(found.lit, [], 'and no card matches, so every card fades');
  assert.deepStrictEqual(
    await page.evaluate(() => document.querySelector('#wireHandles .w-bend')?.getAttribute('data-wire')),
    'wnear',
    'the wire has its handles, as a selected wire has',
  );
  await leave();
  assert.deepStrictEqual((await where()).litWires, ['wfar', 'wnear', 'wnone'], 'closing Find lights them all');
  assert.deepStrictEqual(
    (await where()).selected,
    ['wnear'],
    'and Escape leaves the wire it was on selected, as it leaves a card',
  );
});

await check('the words are matched case-blind, and by every word of the query', async () => {
  assert.strictEqual((await search('ZQNEAR')).count, '1 of 1', 'upper case finds lower');
  await leave();
  assert.strictEqual((await search('approves zqnear')).count, '1 of 1', 'two words, in either order, both of them');
  await leave();
  assert.strictEqual(
    (await search('approves zqfar')).count,
    'No matches',
    'a word that is on another wire is not enough',
  );
  await leave();
  assert.strictEqual(
    (await search('Zqnear approves, and more')).count,
    'No matches',
    'nor is one the wire does not have',
  );
  await leave();
});

await check('a wire far from the view is brought into view when Find goes to it', async () => {
  await page.evaluate(() => window.__fenmyr.selectWire(null));
  await still(page);
  assert(!(await shown('wfar')), 'its words are off the screen to begin with');
  const found = await search('zqfar');
  assert.strictEqual(found.count, '1 of 1', 'it is found');
  assert.deepStrictEqual(found.selected, ['wfar'], 'and selected');
  assert(await shown('wfar'), 'and its words are on the screen, whole');
  await leave();
});

await check('wires and cards are stepped through in reading order, a wire selected and a card not', async () => {
  const first = await search('zq');
  assert.strictEqual(first.count, '1 of 3', 'two wires and a card match');
  assert.deepStrictEqual(first.selected, ['wnear'], 'the first, the wire high on the left, is selected');
  assert.deepStrictEqual(first.litWires, ['wfar', 'wnear'], 'the wires that match are lit, the other fades');
  assert.deepStrictEqual(first.lit, ['G'], 'and so is the card that matches');
  assert.deepStrictEqual(first.cur, [], 'the bar is on the wire, so no card is');
  const second = await step('Enter');
  assert.strictEqual(second.count, '2 of 3', 'Enter goes on');
  assert.deepStrictEqual([second.cur, second.selected], [['G'], []], 'to the card, and the wire is let go');
  const third = await step('Enter');
  assert.strictEqual(third.count, '3 of 3', 'and on');
  assert.deepStrictEqual([third.cur, third.selected], [[], ['wfar']], 'to the wire far off, which is selected');
  assert(await shown('wfar'), 'and in view');
  const wrapped = await step('Enter');
  assert.deepStrictEqual([wrapped.count, wrapped.selected], ['1 of 3', ['wnear']], 'then round to the first');
  const back = await step('Shift+Enter');
  assert.deepStrictEqual([back.count, back.selected], ['3 of 3', ['wfar']], 'and Shift+Enter goes back');
  await leave();
});

await check('what Myra says counts the cards and the wires apart', async () => {
  const say = () =>
    page.evaluate(() => {
      const mine = [...document.querySelectorAll('#mcList .mc-msg:not(.me)')];
      return mine.at(-1)?.textContent ?? '';
    });
  await search('zq');
  assert.match(await say(), /Found 1 card and 2 wires for “zq”/, 'one card and two wires');
  await leave();
  await search('zqfar');
  assert.match(await say(), /Found 1 wire for “zqfar”/, 'a wire alone');
  await leave();
  await search('zqcard');
  assert.match(await say(), /Found 1 card for “zqcard”/, 'and a card alone, as it said');
  await leave();
});

assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
console.log('WIRE WORDS FIND OK');
