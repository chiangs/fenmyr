// Myra's line about /vibe: "Less driving, more vibing? Try /vibe", said once on a board that is not a prototype when a save has
// added cards and it holds three mood pieces, with a Try /vibe button that puts exactly "/vibe " in her box. In her bubble when
// the chat is shut and in the chat when it is open. Not for a note, not for a second card, not again on that board (after a
// restart too, since it is kept on this computer), not on a board a /vibe reading was made from, and not while she is quiet,
// which does not use it up. Typing /v finds /vibe in the menu, and the empty chat of a board with a mood suggests it first,
// filling her box when pressed.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { templateChat } from './support/templateChat.ts';

const NUDGE = 'Less driving, more vibing? Try /vibe';
const at = { x: 0, y: 0, w: 120, h: 150, r: 0 };
const colour = (id: string, x: number) => ({ ...at, id, type: 'colour', x, hex: '#f0b04a', name: id });
const note = { ...at, id: 'n', type: 'note', y: 400, w: 220, h: 140, body: 'A note' };
const board = (id: string, cards: object[], more: object = {}) => ({
  id,
  name: id,
  cards,
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
  ...more,
});
const twoColours = (id: string, more: object = {}) => board(id, [colour('a', 0), colour('b', 150), note], more);
// what the chat of a board holds once a /vibe reading has been made from it: the offer of a new prototype board
const reading = (id: string) => ({
  chat: [
    {
      who: 'myra',
      text: 'What to make: landing page',
      t: 1,
      acts: [
        {
          kind: 'offer',
          board: id,
          offer: { name: 'Landing', stack: 'react', from: ['a', 'b'], build: 'landing page', vibe: 'Mood: calm' },
        },
      ],
    },
  ],
});

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-vn-'));
const boards = [
  twoColours('plain'),
  twoColours('open'),
  twoColours('read', reading('read')),
  twoColours('quiet'),
  twoColours('two'),
  board('full', [colour('a', 0), colour('b', 150), colour('c', 300), note]),
];
let l = await launch({ data, boards, open: 'plain', claude: true, vibeNudge: true });
let { page } = l;
const { openChat, lines, goTo, menuRows, menuShown } = templateChat(page);
// The lag knob also delays style changes that have no transition, and Try /vibe focuses her box as the chat opens, so the
// chat is shown at once: focus() on a box still held hidden does nothing.
const CHANGES_AT_ONCE = '#myra.chat #mChat, #myra.chat #mChat *';
if (process.env.FENMYR_MOTION_DELAY)
  await page.addStyleTag({ content: `${CHANGES_AT_ONCE} { transition-delay: 0s !important; }` });

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

// a card copied and pasted, as Ctrl+C and Ctrl+V do, which adds it and saves the board
const paste = (id: string) =>
  page.evaluate(id => {
    window.__fenmyr.selectOnly([id]);
    window.__fenmyr.copyCards();
    window.__fenmyr.pasteCards();
  }, id);
const bubble = () =>
  page.evaluate(() => ({
    on: !!document.getElementById('mBubble')?.classList.contains('on'),
    text: document.getElementById('mSay')?.textContent ?? '',
    buttons: [...document.querySelectorAll('#mActs button')].map(b => b.textContent ?? ''),
  }));
// her bubble goes by itself after a while; a check that needs it clear does not wait for that
const hush = () => page.evaluate(() => document.getElementById('mBubble')?.classList.remove('on'));
const cardCount = () => page.evaluate(() => window.__fenmyr.curBoard().cards.length);
const chatOpen = () => page.evaluate(() => !!document.getElementById('myra')?.classList.contains('chat'));
const box = () =>
  page.evaluate(() => {
    const el = document.getElementById('mcInput');
    return el instanceof HTMLTextAreaElement
      ? { value: el.value, caret: [el.selectionStart, el.selectionEnd], focused: document.activeElement === el }
      : null;
  });
const nudges = async () => (await lines()).filter(m => m.who === 'myra' && m.text === NUDGE).length;
const told = (): Promise<string[]> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:vibeNudged') ?? '[]'));
const saved = () => page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
const shut = async () => {
  if (await chatOpen()) await page.click('#mcClose');
  await page.waitForFunction(() => !document.getElementById('myra')?.classList.contains('chat'));
};

try {
  await check('a note says nothing: only the third mood piece does', async () => {
    assert.deepStrictEqual(await told(), [], 'nothing is told yet');
    await paste('n');
    assert.strictEqual(await cardCount(), 4, 'two colour cards and two notes');
    assert.strictEqual((await bubble()).on, false, 'a card that is a note says nothing');
    await paste('a');
    assert.strictEqual(await cardCount(), 5, 'a third colour card');
    await page.waitForFunction(() => document.getElementById('mBubble')?.classList.contains('on'));
    assert.deepStrictEqual(await bubble(), { on: true, text: NUDGE, buttons: ['Try /vibe'] });
    assert.deepStrictEqual(await told(), ['plain'], 'and it is kept for this board on this computer');
  });

  await check('Try /vibe opens the chat and puts exactly "/vibe " in her box, caret after it', async () => {
    assert.strictEqual(await chatOpen(), false, 'the chat was shut');
    await page.click('#mActs button');
    await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
    await still(page);
    assert.deepStrictEqual(await box(), { value: '/vibe ', caret: [6, 6], focused: true });
    assert.strictEqual(await nudges(), 0, 'and it did not send anything');
    await page.fill('#mcInput', '/v');
    await page.waitForFunction(() => !!document.querySelector('.slash-menu:not([hidden]) button'));
    assert.ok(await menuShown());
    const row = (await menuRows()).find(r => r.key === 'vibe');
    assert.deepStrictEqual(
      [row?.name, row?.tag, row?.line],
      ['/vibe', '<what to make>', 'Make a prototype from the mood of the board'],
      'typing /v lists /vibe',
    );
    await page.fill('#mcInput', '');
  });

  await check('a fourth card says nothing more on that board', async () => {
    const before = (await lines()).length;
    await paste('b');
    assert.strictEqual((await lines()).length, before, 'no new line in the open chat');
    assert.strictEqual((await bubble()).on, false, 'and nothing in her bubble');
    await shut();
    await paste('a');
    assert.strictEqual((await bubble()).on, false, 'with the chat shut either');
    assert.deepStrictEqual(await told(), ['plain']);
    await saved();
  });

  await check('with the chat open it is a line in the chat, with the same button', async () => {
    await goTo('open');
    await openChat();
    const before = (await lines()).length;
    await paste('a');
    await page.waitForFunction(n => document.querySelectorAll('#mcList .mc-msg').length > n, before);
    const said = (await lines()).slice(before);
    assert.deepStrictEqual(
      said.map(m => [m.who, m.text, m.acts]),
      [['myra', NUDGE, ['Try /vibe']]],
    );
    assert.strictEqual((await bubble()).on, false, 'and her bubble stays shut');
    await page.fill('#mcInput', 'something I was typing');
    await page.locator('#mcList .m-acts button', { hasText: 'Try /vibe' }).click();
    assert.deepStrictEqual(await box(), { value: '/vibe ', caret: [6, 6], focused: true }, 'it replaces the draft');
    await page.fill('#mcInput', '');
    assert.deepStrictEqual(await told(), ['plain', 'open']);
  });

  await check('a board a reading was made from is not told', async () => {
    await goTo('read');
    await shut();
    await paste('a');
    assert.strictEqual((await bubble()).on, false);
    assert.deepStrictEqual(await told(), ['plain', 'open'], 'and nothing is used up');
  });

  await check('a quiet Myra says nothing and keeps it for a time she can', async () => {
    await goTo('quiet');
    await page.evaluate(() => window.__fenmyr.setGreet(false, 'quiet'));
    await paste('a');
    assert.strictEqual((await bubble()).on, false, 'quiet says nothing');
    assert.deepStrictEqual(await told(), ['plain', 'open'], 'and it is not used up');
    await page.evaluate(() => window.__fenmyr.setGreet(false, 'normal'));
    await paste('b');
    await page.waitForFunction(() => document.getElementById('mBubble')?.classList.contains('on'));
    assert.strictEqual((await bubble()).text, NUDGE, 'it comes with the next card');
  });

  await check('a board that opens with its mood is told only when a card is added', async () => {
    await goTo('full');
    await shut();
    await hush();
    await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => window.__fenmyr.curBoard().cards.length === 3);
    assert.strictEqual((await bubble()).on, false, 'a save that takes a card away says nothing');
    await paste('a');
    await page.waitForFunction(() => document.getElementById('mBubble')?.classList.contains('on'));
    assert.strictEqual((await bubble()).text, NUDGE);
    assert.deepStrictEqual(await told(), ['plain', 'open', 'quiet', 'full']);
  });

  await check('the empty chat suggests it first on a board with a mood, and pressing it fills her box', async () => {
    await goTo('full');
    await openChat();
    const ideas = () => page.$$eval('#mcList .mc-ideas button', bs => bs.map(b => b.textContent ?? ''));
    assert.strictEqual((await ideas())[0], NUDGE, 'three colour cards: first among the suggestions');
    const before = (await lines()).length;
    await page.locator('#mcList .mc-ideas button', { hasText: NUDGE }).click();
    assert.deepStrictEqual(await box(), { value: '/vibe ', caret: [6, 6], focused: true });
    assert.strictEqual((await lines()).length, before, 'and nothing was sent');
    await page.fill('#mcInput', '');
    await goTo('two');
    await openChat();
    await page.waitForSelector('#mcList .mc-ideas button');
    assert.ok(!(await ideas()).includes(NUDGE), 'two colour cards: not offered');
  });

  await saved();
  await l.close();

  // the same data folder opened again: the board has its mood and a card is added, and it is not told a second time
  l = await launch({ data, open: 'plain', claude: true, vibeNudge: true });
  page = l.page;
  await check('after a restart it is not said again on a board it was said on', async () => {
    assert.ok((await told()).includes('plain'), 'what was told is still kept');
    assert.ok(
      (await page.evaluate(() => window.__fenmyr.curBoard().cards.filter(c => c.type === 'colour').length)) >= 3,
      'the board holds its mood',
    );
    await paste('a');
    assert.strictEqual((await bubble()).on, false, 'nothing said');
  });
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeNudge: ok');
} finally {
  await l.close();
  fs.rmSync(data, { recursive: true, force: true });
}
