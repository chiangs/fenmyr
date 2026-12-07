// What the page does with the window Default runs with. A stand-in Claude Code reports a window of 1,000,000 tokens with
// each answer, and the page guesses 200,000 until the host has learned it. A board of 120 notes of 1,500 characters is
// too big for a quarter of the guess and fits a quarter of the real window: before any answer the board chip reads "Board
// · trimmed" and the first question sends the board cut to fit; once Myra has answered, the chip reads "Board" with
// nothing done by the person (it is read with no key or pointer between), and the second question sends the board whole.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { launch } from './support/launch.ts';
import { modelKit } from './support/modelKit.ts';
import { still } from './support/settled.ts';

const note = (i: number): Card => ({
  id: `n${i}`,
  type: 'note',
  x: (i % 10) * 260,
  y: Math.floor(i / 10) * 180,
  w: 220,
  h: 140,
  body: `Note ${i}: `.padEnd(1_500, 'abcdefghij'),
});
const cards = Array.from({ length: 120 }, (_, i) => note(i));

// no model is chosen, so the choice is Default
const l = await launch({ boards: [{ id: 'big', name: 'big', cards, links: [], tray: [] }], open: 'big', claude: true });
const { page } = l;
const { ask, sentAbout, reportWindow } = modelKit(l);
reportWindow(1_000_000);

const chip = () => page.evaluate(() => document.querySelector('#mcSees .mcs-chip.board .mcs-t')?.textContent ?? '');
const chipReads = (label: string) =>
  page.waitForFunction(
    label => document.querySelector('#mcSees .mcs-chip.board .mcs-t')?.textContent === label,
    label,
    { timeout: 10_000 },
  );
// the board is the one line of the prompt that starts with its first key, and "cutToFit" is in it only when it was cut
const cutToFit = async (words: string) => {
  const { prompt } = await sentAbout(words);
  const line = prompt.split('\n').find(s => s.startsWith('{"today"'));
  assert(line, 'the prompt holds the board');
  return /"cutToFit":/.test(line);
};

await page.click('#mPill');
await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
await still(page);
await chipReads('Board · trimmed');

await ask('cloudberry one');
assert(await cutToFit('cloudberry one'), 'the first question sent the board cut to fit the guess');

// nothing is pressed or pointed at from here to the chip
await chipReads('Board');
assert.strictEqual(await chip(), 'Board', 'after her answer the chip no longer says trimmed');

await ask('cloudberry two');
assert(!(await cutToFit('cloudberry two')), 'and the second question sent the whole board');

assert.deepStrictEqual(l.errors, [], 'no page errors');
await l.close();
console.log('DEFAULT WINDOW CHIP OK');
