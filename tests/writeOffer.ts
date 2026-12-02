// A recording is written out only when asked. After a voice memo or a camera video, Myra offers to, in her bubble or the
// chat, and nothing is transcribed until a button is pressed. A dropped video gets no offer, nor does anything while
// she's Quiet or in the browser version. Without whisper.cpp she says once, after the first recording, where to get it. The microphone and camera
// are Chromium's fake ones, and FENMYR_WHISPER_BIN names a stand-in that isn't there until the test writes it, so the
// speech model is never downloaded.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { silentWav } from './support/silentWav.ts';
import { board, card } from './support/zipKit.ts';

declare global {
  interface Window {
    __transcribed?: number;
  }
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-offer-'));
const program = path.join(work, 'whisper-cli');
const model = path.join(work, 'model.bin');
fs.writeFileSync(model, '');
const WORDS = 'Zqwords from the stand-in';
const PLACE = 'Settings → Connections → whisper.cpp';
const A_COMMAND = /\b(yay|sudo|pacman|brew|apt|dnf|zypper)\b/;
const CANT_FIND = 'I can’t find that recording on this board ✦';
const OFFER = ['Write it out', 'Not now'];

const view = { x: 0, y: 0, z: 1 };
const boards = [
  board('ba', { v: BOARD_FORMAT, view, cards: [card('cam', 'video', { x: 700, y: 130, w: 360, h: 246, r: 0 })] }),
  board('bb', { v: BOARD_FORMAT, view, cards: [card('onB', 'note', { x: 600, y: 300, body: 'Zqon board B' })] }),
];
const l = await launch({
  boards,
  open: 'ba',
  env: { FENMYR_WHISPER_BIN: program, FENMYR_WHISPER_MODEL: model },
  flags: ['--use-fake-device-for-media-stream'],
});
const { page } = l;

const el = (id: string, selector: string) => page.locator(`#cards [data-id="${id}"] ${selector}`);
const bubble = page.locator('#mBubble.on');
const bubbleSays = (words: string) => page.locator('#mBubble.on #mSay', { hasText: words }).waitFor();
const bubbleButtons = () => page.locator('#mActs button').allTextContents();
const press = (label: string) => page.locator('#mActs button', { hasText: label }).click();
const transcribed = () => page.evaluate(() => window.__transcribed);
// a call made after the app's own is answered after it, so by then whatever followed a recording has been said
const answered = () => page.evaluate(() => window.Fenmyr.speechStatus().then(() => {}));
const hush = () => page.evaluate(() => document.getElementById('mBubble')?.classList.remove('on'));
const saysNothing = async (what: string) => {
  await answered();
  assert.strictEqual(await bubble.count(), 0, `${what}: ${await page.locator('#mSay').textContent()}`);
};
const openBoard = (id: string) => page.evaluate(id => window.__fenmyr.openBoard(id), id);
const memoShows = async (id: string) => [
  await el(id, '.memo-tx').textContent(),
  await el(id, '[data-act="memo-tx"]').count(),
];
const wordsShown = (selector: string) =>
  page.waitForFunction(
    ([selector, words]) => document.querySelector(selector ?? '')?.textContent === words,
    [selector, WORDS],
  );
const memoWords = (id: string) => wordsShown(`#cards [data-id="${id}"] .memo-tx`);
const NOT_WRITTEN = ['Not written out yet.', 1];

// starts a memo with `start` and stops it once the clock on it has moved, so there is sound to write out
async function record(id: string, start: 'memo-start' | 'memo-replace') {
  await el(id, `[data-act="${start}"]`).click();
  await page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    const time = document.querySelector(`#cards [data-id="${id}"] .memo-time`)?.textContent;
    return c?.type === 'voiceMemo' && c.rec === true && !c.starting && !c.count && time !== '0:00';
  }, id);
  await el(id, '[data-act="memo-stop"]').click();
  await page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return c?.type === 'voiceMemo' && c.rec === false && !!c.src;
  }, id);
}
const recordOver = (id: string) => record(id, 'memo-replace');

async function withoutProgram() {
  await page.keyboard.press('a');
  await page.waitForFunction(() => document.getElementById('ghost')?.classList.contains('on'));
  assert.strictEqual(await bubble.count(), 0, 'picking the voice memo tool says nothing about whisper.cpp');
  await page.mouse.move(300, 280);
  await page.mouse.click(360, 320);
  const id = await page.evaluate(() => window.__fenmyr.curBoard()?.cards.find(c => c.type === 'voiceMemo')?.id ?? '');

  await record(id, 'memo-start');
  await bubbleSays('Recording works!');
  const said = (await page.locator('#mSay').textContent()) ?? '';
  assert.ok(said.includes(PLACE), `after recording, Myra names the row: ${said}`);
  assert.doesNotMatch(said, A_COMMAND, 'and no command');
  assert.deepStrictEqual(await bubbleButtons(), [], 'with nothing to press');
  assert.deepStrictEqual(await memoShows(id), NOT_WRITTEN, 'the card keeps its button');

  await hush();
  await recordOver(id);
  await saysNothing('a second recording says nothing');
  assert.deepStrictEqual(await memoShows(id), NOT_WRITTEN);
  return id;
}

async function chattiness(value: 'quiet' | 'normal') {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="myra"]');
  await page.locator(`[data-seg="chat"] [data-v="${value}"]:visible`).click();
  await page.keyboard.press('Escape');
  await still(page);
}

async function quiet(id: string) {
  await chattiness('quiet');
  await hush();
  await recordOver(id);
  await saysNothing('Quiet gets no offer');
  assert.deepStrictEqual(await memoShows(id), NOT_WRITTEN, 'and the card keeps its button');
  await chattiness('normal');
}

// the browser version can't write anything out, so it offers nothing and names no program
async function inABrowser(id: string) {
  const native = (on: boolean) => page.evaluate(on => Object.assign(window.Fenmyr, { native: on }), on);
  await native(false);
  await hush();
  await recordOver(id);
  await saysNothing('the browser version gets no offer');
  await native(true);
}

async function memoOffer(id: string) {
  await recordOver(id);
  await bubbleSays('Want me to write out your voice memo?');
  assert.deepStrictEqual(await bubbleButtons(), OFFER);
  assert.deepStrictEqual([await transcribed(), await memoShows(id)], [0, NOT_WRITTEN], 'nothing is written out yet');
  await press('Write it out');
  await memoWords(id);
  assert.strictEqual(await transcribed(), 1, 'pressing writes it out');
}

async function cameraOffer() {
  const before = await transcribed();
  await el('cam', '[data-act="vd-start"]').click();
  await page.waitForFunction(() => {
    const time = document.querySelector('#cards [data-id="cam"] .vd-rtime')?.textContent;
    return !!time && time !== '0:00';
  });
  await el('cam', '[data-act="vd-stop"]').click();
  await bubbleSays('Want me to write out your video?');
  assert.deepStrictEqual(await bubbleButtons(), OFFER);
  assert.strictEqual(await transcribed(), before, 'a video is not written out on its own either');
  await press('Write it out');
  await wordsShown('#cards [data-id="cam"] .vd-txt-body');
}

async function droppedFile() {
  await hush();
  await page.evaluate(async sound => {
    const blob = await (await fetch(sound)).blob(),
      files = new DataTransfer();
    files.items.add(new File([blob], 'Zqdropped.mp4', { type: 'video/mp4' }));
    const at = { clientX: 1000, clientY: 680, bubbles: true, cancelable: true, dataTransfer: files },
      stage = document.getElementById('stage');
    stage?.dispatchEvent(new DragEvent('dragover', at));
    stage?.dispatchEvent(new DragEvent('drop', at));
  }, silentWav(8000));
  await page.waitForFunction(() =>
    window.__fenmyr.curBoard()?.cards.some(c => c.type === 'video' && c.title === 'Zqdropped' && !!c.src),
  );
  await saysNothing('a dropped video file gets no offer');
}

async function otherBoard(id: string) {
  await recordOver(id);
  await bubbleSays('Want me to write out your voice memo?');
  const before = await transcribed();
  await openBoard('bb');
  await still(page);
  await press('Write it out');
  await bubbleSays(CANT_FIND);
  assert.deepStrictEqual(await bubbleButtons(), OFFER, 'the button stays');
  assert.strictEqual(await transcribed(), before, 'and nothing is transcribed');
  await openBoard('ba');
  await still(page);
  await press('Write it out');
  await memoWords(id);
}

async function inTheChat(id: string) {
  await hush();
  await page.click((await page.isVisible('#mPill')) ? '#mPill' : '[data-hub="myra"]');
  await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
  await still(page);
  const offers = page.locator('#mcList button', { hasText: 'Write it out' });
  const lastLine = () => page.locator('#mcList .mc-msg').last();

  await recordOver(id);
  await offers.waitFor();
  assert.match((await lastLine().textContent()) ?? '', /^Want me to write out your voice memo\?/);
  const before = await transcribed();
  await offers.click();
  await memoWords(id);
  assert.strictEqual(await transcribed(), (before ?? 0) + 1, 'the button in the chat writes it out');

  await recordOver(id);
  await offers.waitFor();
  await page.evaluate(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    if (c?.type === 'voiceMemo') c.transcript = 'Zqcorrected by hand';
    window.__fenmyr.renderAll();
  }, id);
  const written = await transcribed();
  await offers.click();
  assert.deepStrictEqual(
    [await transcribed(), await el(id, '.memo-tx').textContent()],
    [written, 'Zqcorrected by hand'],
    'an offer pressed after the words are there leaves them alone',
  );

  await recordOver(id);
  await offers.waitFor();
  await page.evaluate(id => {
    const cards = window.__fenmyr.curBoard()?.cards ?? [];
    cards.splice(
      cards.findIndex(c => c.id === id),
      1,
    );
    window.__fenmyr.renderAll();
  }, id);
  await offers.click();
  await page.locator('#mcList .mc-msg', { hasText: CANT_FIND }).waitFor();
  assert.strictEqual(await offers.count(), 1, 'the chat keeps the one button, with no second copy');
}

try {
  await page.evaluate(() => {
    const real = window.Fenmyr.transcribe;
    window.__transcribed = 0;
    window.Fenmyr.transcribe = audio => {
      window.__transcribed = (window.__transcribed ?? 0) + 1;
      return real(audio);
    };
  });
  const memo = await withoutProgram();
  fs.writeFileSync(program, `#!/bin/sh\necho ${WORDS}\n`, { mode: 0o755 });
  await quiet(memo);
  await inABrowser(memo);
  await memoOffer(memo);
  await cameraOffer();
  await droppedFile();
  await otherBoard(memo);
  await inTheChat(memo);
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('WRITE OFFER OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
