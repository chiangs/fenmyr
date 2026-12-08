// The page logs what Myra says for the tests (window.__fenmyr.said): every line say() shows, in order, with the labels of
// its buttons, whether it goes to the bubble or the chat. A test waits for a whole line after a mark, or counts how often
// a line was said, instead of reading whichever line her bubble shows: an earlier one can still be up.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { heardLine, saidLike, saidLines, saidMark, saidSince } from './support/said.ts';
import { still } from './support/settled.ts';

const l = await launch({
  boards: [
    {
      id: 'b',
      name: 'B',
      cards: [{ id: 'n1', type: 'note', x: 100, y: 100, w: 220, h: 120, r: 0, text: 'A note' }],
      links: [],
      tray: [],
      view: { x: 300, y: 200, z: 1 },
    },
  ],
  open: 'b',
});
const { page } = l;
const make = (name: string) =>
  page.evaluate(async name => {
    const t = await window.__fenmyr.saveAsTemplate(name, null, { desc: '', mode: 'add' });
    if (t) await window.__fenmyr.useTemplate(t, 'add');
  }, name);

try {
  // her bubble: each line is logged in the order she said it, whole
  const start = await saidMark(page);
  await make('First');
  await make('Second');
  const said = await saidSince(page, start);
  assert.deepStrictEqual(
    said.map(s => s.text),
    ['Here’s “First” ✦ It’s all yours to change.', 'Here’s “Second” ✦ It’s all yours to change.'],
    'her lines are logged whole, oldest first',
  );
  assert.deepStrictEqual(said[0]?.acts, [], 'a line with no buttons has no labels');
  assert.strictEqual(
    await page.evaluate(() => document.getElementById('mSay')?.textContent),
    'Here’s “Second” ✦ It’s all yours to change.',
    'the bubble shows only the newest, which is why a test reads the log',
  );

  // a mark leaves out what was said before it
  const mark = await saidMark(page);
  assert.strictEqual(mark, (await saidLines(page)).length, 'the mark is how many lines there are');
  assert.deepStrictEqual(await saidSince(page, mark), [], 'nothing is after it yet');
  await make('Third');
  assert.strictEqual(
    (await heardLine(page, mark, 'Third')).text,
    'Here’s “Third” ✦ It’s all yours to change.',
    'a line after the mark is found by its words',
  );
  assert.strictEqual(
    (await heardLine(page, mark, /^Here’s “Third” ✦/)).text,
    'Here’s “Third” ✦ It’s all yours to change.',
    'or by a pattern',
  );
  assert.deepStrictEqual(
    (await saidLike(page, 0, 'Here’s “')).length,
    3,
    'and a line said three times is counted three times',
  );

  // a line that isn't there fails with every line said since the mark
  let named = '';
  try {
    await heardLine(page, mark, 'Fourth', { timeout: 300, label: 'her line about Fourth' });
  } catch (e) {
    named = e instanceof Error ? e.message : String(e);
  }
  assert.match(named, /^her line about Fourth never came in 300 ms/, 'it names what it waited for');
  assert.match(named, /Here’s “Third” ✦/, 'and shows what she said instead');

  // her chat: the same lines go to the log, and the ones with buttons say which
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);
  const inChat = await saidMark(page);
  await make('Fourth');
  assert.strictEqual(
    (await heardLine(page, inChat, 'Here’s “Fourth”')).text,
    'Here’s “Fourth” ✦ It’s all yours to change.',
    'a line into the open chat is logged too',
  );
  await page.fill('#mcInput', '/template');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  const asked = await heardLine(page, inChat, 'Say which one after /template');
  assert.deepStrictEqual(asked.acts, ['Open the template picker'], 'and the labels of a line’s buttons come with it');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('SAY LOG OK');
} finally {
  await l.close();
}
