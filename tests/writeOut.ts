// Writing out a voice memo or a video: one that fails says why and can be tried again, words that arrive after another
// board was opened (or after the card went to Unsorted) land on the card they belong to, and a memo recorded over loses
// its old words. The microphone is Chromium's fake one and `Fenmyr.transcribe` a stub, so no speech program runs, and
// FENMYR_WHISPER_BIN names none, so a whisper.cpp on this computer changes nothing Myra says after a recording.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';
import { silentWav } from './support/silentWav.ts';
import { board, byId, card } from './support/zipKit.ts';

declare global {
  interface Window {
    __held?: ((words: string) => void)[];
  }
}

const SOUND = silentWav(8000);
const memo = (id: string, x: number, y: number, more: Record<string, unknown> = {}) =>
  card(id, 'voiceMemo', { x, y, w: 290, h: 150, r: 0, title: `Zq${id}`, src: SOUND, dur: 1, ...more });
const video = (id: string, x: number, y: number) =>
  card(id, 'video', { x, y, w: 360, h: 246, r: 0, title: `Zq${id}`, src: SOUND, dur: 1 });
const view = { x: 0, y: 0, z: 1 };
const boards = [
  board('ba', {
    v: BOARD_FORMAT,
    view,
    cards: [
      memo('retried', 300, 130),
      memo('replaced', 640, 130, { transcript: 'Zqwords of the old recording' }),
      memo('late', 980, 130),
      memo('away', 300, 520),
      video('clip', 640, 480),
      memo('shelved', 1040, 520),
    ],
  }),
  board('bb', { v: BOARD_FORMAT, view, cards: [card('onB', 'note', { x: 600, y: 300, body: 'Zqon board B' })] }),
];
const l = await launch({
  boards,
  open: 'ba',
  env: { FENMYR_WHISPER_BIN: path.join(import.meta.dirname, 'no-whisper-here') },
  flags: ['--use-fake-device-for-media-stream'],
});
const { page } = l;

const el = (id: string, selector: string) => page.locator(`#cards [data-id="${id}"] ${selector}`);
const text = (id: string, selector: string) => el(id, selector).textContent();
// what the memo says in place of its words, and how many buttons offer to write it out
const memoShows = async (id: string) => [await text(id, '.memo-tx'), await el(id, '[data-act="memo-tx"]').count()];
const videoShows = async (id: string) => [
  await text(id, '.vd-txt-body'),
  await el(id, '.vd-txt-acts [data-act="vd-tx"]').count(),
];
const wordsOn = (id: string) =>
  page.evaluate(id => {
    const b = window.__fenmyr.curBoard();
    const c = [...(b?.cards ?? []), ...(b?.tray ?? [])].find(c => c.id === id);
    return c?.type === 'voiceMemo' || c?.type === 'video' ? (c.transcript ?? null) : null;
  }, id);
const drawn = () =>
  page.evaluate(() => [...document.querySelectorAll('#cards .card')].map(e => e.getAttribute('data-id')));
const fileOf = (id: string) => JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
const openBoard = (id: string) => page.evaluate(id => window.__fenmyr.openBoard(id), id);

const fails = (why: string) =>
  page.evaluate(why => {
    window.Fenmyr.transcribe = async () => {
      throw new Error(why);
    };
  }, why);
const hears = (words: string) =>
  page.evaluate(words => {
    window.Fenmyr.transcribe = async () => words;
  }, words);
// every writing out waits until the test answers it, in the order they were asked for
const holds = () =>
  page.evaluate(() => {
    const held: ((words: string) => void)[] = [];
    window.__held = held;
    window.Fenmyr.transcribe = () => new Promise<string>(done => held.push(done));
  });
const asked = (n: number) => page.waitForFunction(n => window.__held?.length === n, n);
// answers one, then waits for whatever it changes on board A to be written
async function answer(n: number, words: string) {
  await page.evaluate(([n, words]) => window.__held?.[n]?.(words), [n, words] as const);
  await page.evaluate(() => window.__fenmyr.changeBoard('ba', () => false));
  await still(page);
}

async function recordOver(id: string) {
  await el(id, '[data-act="memo-replace"]').click();
  await page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return c?.type === 'voiceMemo' && c.rec === true && !c.starting && !c.count;
  }, id);
  await el(id, '[data-act="memo-stop"]').click();
  await page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return c?.type === 'voiceMemo' && c.rec === false;
  }, id);
}

// a recording is written out only when asked
async function recordAndWrite(id: string) {
  await recordOver(id);
  await el(id, '[data-act="memo-tx"]').click();
}

async function retry() {
  assert.deepStrictEqual(
    await memoShows('retried'),
    ['Not written out yet.', 1],
    'a recording nobody has written out says so and offers to',
  );
  await fails('Zqno speech program');
  await recordAndWrite('retried');
  await page.waitForFunction(
    () => document.querySelector('#cards [data-id="retried"] .memo-tx')?.textContent === 'Zqno speech program',
  );
  assert.deepStrictEqual(
    await memoShows('retried'),
    ['Zqno speech program', 1],
    'a memo that failed shows why and keeps a button to write it out',
  );
  await el('clip', '.vd-txb').click();
  await page.waitForFunction(
    () => document.querySelector('#cards [data-id="clip"] .vd-txt-body')?.textContent === 'Zqno speech program',
  );
  assert.deepStrictEqual(await videoShows('clip'), ['Zqno speech program', 1], 'and so does a video');
  await hears('Zqheard the second time');
  await el('retried', '[data-act="memo-tx"]').click();
  await page.waitForFunction(
    () => document.querySelector('#cards [data-id="retried"] .memo-tx')?.textContent === 'Zqheard the second time',
  );
  assert.deepStrictEqual(await memoShows('retried'), ['Zqheard the second time', 0], 'trying again writes it out');
}

async function replace() {
  await fails('Zqcould not hear it');
  await recordAndWrite('replaced');
  await page.waitForFunction(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'replaced');
    return c?.type === 'voiceMemo' && c.txNote === 'Zqcould not hear it';
  });
  assert.deepStrictEqual(
    [await wordsOn('replaced'), await text('replaced', '.memo-tx')],
    [null, 'Zqcould not hear it'],
    'the old recording’s words are gone from a memo recorded over',
  );

  await holds();
  await el('late', '[data-act="memo-tx"]').click();
  await asked(1);
  await recordAndWrite('late');
  await asked(2);
  await answer(0, 'Zqabout the old recording');
  assert.deepStrictEqual(
    [await wordsOn('late'), await memoShows('late')],
    [null, ['Writing it out…', 0]],
    'words that arrive for a recording since replaced are not kept, and the new one is still being written out',
  );
  await answer(1, 'Zqabout the new recording');
  assert.strictEqual(await wordsOn('late'), 'Zqabout the new recording', 'and the new one gets its own words');
}

async function otherBoard() {
  await holds();
  await recordAndWrite('away');
  await asked(1);
  await openBoard('bb');
  await openBoard('ba');
  await still(page);
  assert.deepStrictEqual(
    await memoShows('away'),
    ['Writing it out…', 0],
    'coming back to a recording still being written out finds it saying so',
  );
  await openBoard('bb');
  await still(page);
  await answer(0, 'Zqsaid on board A');
  assert.deepStrictEqual(await drawn(), ['onB'], 'no card from board A is drawn on board B');
  assert.strictEqual(byId(fileOf('ba'), 'away').transcript, 'Zqsaid on board A', 'board A’s file holds the words');
  assert.deepStrictEqual(
    fileOf('bb').cards.map((c: { id: string }) => c.id),
    ['onB'],
    'board B’s file holds only its own card',
  );
  await openBoard('ba');
  await still(page);
  assert.deepStrictEqual(await memoShows('away'), ['Zqsaid on board A', 0], 'and the card on board A shows them');
}

async function onceAndUnsorted() {
  await holds();
  await el('clip', '.vd-txb').click();
  await asked(1);
  await el('clip', '.vd-txb').click();
  await answer(0, 'Zqsaid in the video');
  assert.deepStrictEqual(
    [await videoShows('clip'), await page.evaluate(() => window.__held?.length)],
    [['Zqsaid in the video', 0], 1],
    'a second press while it is being written out starts nothing',
  );

  await holds();
  await el('shelved', '[data-act="memo-tx"]').click();
  await asked(1);
  const from = await rect(page, '#cards [data-id="shelved"] .memo-top'),
    to = await rect(page, '#tray');
  await page.mouse.move(from.x + from.width - 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.tray.some(c => c.id === 'shelved'));
  await answer(0, 'Zqsaid before it was put away');
  assert.deepStrictEqual(
    [await wordsOn('shelved'), (await drawn()).includes('shelved')],
    ['Zqsaid before it was put away', false],
    'a card sent to Unsorted meanwhile keeps its words there and is not drawn back on the board',
  );
}

try {
  await retry();
  await replace();
  await otherBoard();
  await onceAndUnsorted();
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('WRITE OUT OK');
} finally {
  await l.close();
}
