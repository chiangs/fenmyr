// The open chat is drawn for a board before openBoard() answers, so what looks at the page as soon as a board is open
// finds that board's chat and not the last one's.
import assert from 'node:assert';
import { launch } from './support/launch.ts';

const card = { id: 'n', type: 'note', x: 300, y: 200, w: 220, h: 140, r: 0, color: 'white', text: 'A note' };
const board = (id: string, text: string) => ({
  id,
  name: id,
  cards: [card],
  links: [],
  tray: [],
  chat: [{ who: 'myra', text, t: 1 }],
});
const l = await launch({
  boards: [board('one', 'Said on one.'), board('two', 'Said on two.')],
  open: 'one',
  settings: { chatKeep: 'board' },
});
try {
  const { page } = l;
  await page.click('#mPill');
  await page.locator('#mcList .mc-msg', { hasText: 'Said on one.' }).waitFor();
  // read in the same task openBoard() answers in, so a chat drawn on a timer is caught every time
  const said = await page.evaluate(async () => {
    await window.__fenmyr.openBoard('two');
    return [...document.querySelectorAll('#mcList .mc-msg')].map(m => m.textContent?.includes('Said on two.'));
  });
  assert.deepStrictEqual(said, [true], 'the chat is this board’s as soon as the board is open');
  assert.deepStrictEqual(l.errors, []);
  console.log('CHAT ON OPEN OK');
} finally {
  await l.close();
}
