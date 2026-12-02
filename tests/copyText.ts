// Ctrl+C copies the words a person selected, not the selected cards. With a card selected, part of Myra's reply copies
// as text and Ctrl+X leaves the card where it is; with no words selected, Ctrl+C copies the cards as before, also after
// words were selected and the person went back to the board. On a prototype board a build error in the preview can be
// selected and copied, so it can be pasted to Myra.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Card } from '../src/shared/model.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const note: Card = { id: 'n1', type: 'note', x: 80, y: 80, w: 220, h: 140, body: 'Card words' };
const { repo } = freshRepo('fenmyr-copy-text-');
fs.mkdirSync(path.join(repo, 'prototypes'));
const l = await launch({
  boards: [
    {
      id: 'b',
      name: 'Copying',
      cards: [note],
      links: [],
      tray: [],
      chat: [{ who: 'myra', text: 'Her words to copy.', t: 1 }],
    },
  ],
  open: 'b',
});
const { page } = l;

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

const clipboard = () => l.app.evaluate(({ clipboard }) => clipboard.readText());
const clear = () => l.app.evaluate(({ clipboard }) => clipboard.writeText('before'));
// the clipboard once it has changed from 'before', which the card copy writes after the key, or 'before' if it never does
async function clipped() {
  for (let i = 0; i < 50; i++) {
    const now = await clipboard();
    if (now !== 'before') return now;
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r(true))));
  }
  return clipboard();
}
const selectCard = () =>
  page.evaluate(() => {
    window.__fenmyr.selectOnly(['n1']);
    window.__fenmyr.applyToolbar();
  });
const selectWords = (selector: string, words: string) =>
  page.evaluate(
    ({ selector, words }) => {
      const el = [...document.querySelectorAll(selector)].find(e => e.textContent?.includes(words));
      const walker = el && document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker?.nextNode(); n; n = walker?.nextNode()) {
        const at = n.textContent?.indexOf(words) ?? -1;
        if (at < 0) continue;
        const r = document.createRange();
        r.setStart(n, at);
        r.setEnd(n, at + words.length);
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(r);
        return true;
      }
      return false;
    },
    { selector, words },
  );
const cardIds = () => page.evaluate(() => window.__fenmyr.curBoard().cards.map(c => c.id));

await page.click('#mPill');
await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
await still(page);

await check('words selected in her reply copy, not the selected card', async () => {
  await selectCard();
  assert(await selectWords('#mcList .mc-msg', 'words to copy'), 'her words are on screen');
  await clear();
  await page.keyboard.press('Control+c');
  assert.strictEqual(await clipped(), 'words to copy', 'the selected words are on the clipboard');
});

await check('Ctrl+X on her words leaves the card on the board', async () => {
  await clear();
  await page.keyboard.press('Control+x');
  await still(page);
  assert.deepStrictEqual(await cardIds(), ['n1'], 'the card is still there');
  assert.notStrictEqual(await clipboard(), 'Card words', 'and the card was not put on the clipboard');
});

await check('with no words selected, Ctrl+C copies the selected card', async () => {
  // as when the person has gone back to the board: no words selected and no text box with the keys
  await page.evaluate(() => {
    getSelection()?.removeAllRanges();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await selectCard();
  await clear();
  await page.keyboard.press('Control+c');
  assert.strictEqual(await clipped(), 'Card words', 'the card copies as before');
});

await check('after selecting her words, clicking the card on the board copies the card', async () => {
  assert(await selectWords('#mcList .mc-msg', 'words to copy'), 'her words are selected again');
  const box = await page.locator('.card[data-id="n1"]').boundingBox();
  assert(box, 'the card is drawn');
  await page.mouse.click(box.x + 20, box.y + box.height - 20);
  await still(page);
  await clear();
  await page.keyboard.press('Control+c');
  assert.strictEqual(await clipped(), 'Card words', 'a click on the board leaves no words selected');
});

await check('a build error in the preview can be selected and copied', async () => {
  const dir = await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Checkout', stack: 'react' });
    await window.Fenmyr.save({
      id: 'pb',
      name: 'Checkout',
      folder: 'pf',
      kind: 'prototype',
      proto,
      cards: [{ id: 'c1', type: 'note', x: 40, y: 40, w: 220, h: 140, body: 'A card' }],
      wires: [],
      tray: [],
    });
    return proto.dir;
  }, repo);
  // code that can't be bundled, as a build that broke leaves it
  fs.writeFileSync(path.join(repo, dir, 'src/App.tsx'), 'export function App( {\n');
  await page.evaluate(async () => {
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('pb');
    window.__fenmyr.selectOnly(['c1']);
  });
  const error = page.locator('#pr-preview .pv-error');
  await error.waitFor({ state: 'visible', timeout: 20000 });
  await error.click({ clickCount: 3 });
  const picked = await page.evaluate(() => String(getSelection() ?? ''));
  assert.match(picked, /couldn’t be built/, 'a triple click selects the error');
  await clear();
  await page.keyboard.press('Control+c');
  assert.match(await clipped(), /couldn’t be built/, 'and Ctrl+C copies it, not the selected card');
});

await l.close();
console.log('COPY TEXT OK');
