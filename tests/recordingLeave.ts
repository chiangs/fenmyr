// Opening another board while a voice memo or a video records asks first. Keep recording stays, with the card selected;
// Stop and open saves the recording to its own card on its own board, and only then opens the other board. Opening the
// board that is open reloads nothing and asks nothing, and a second way out while the question is up does not ask again.
// Deleting the open board throws the recording away without asking, because the delete was confirmed. The microphone and
// the camera are Chromium's fake ones, and each stream the page opens is listed so the test sees none left running.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import {
  FAKE_DEVICES,
  memoRecording,
  openTracks,
  streamsOpened,
  videoRecording,
  watchStreams,
} from './support/recordKit.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const A = 'Recording board';
const B = 'Second board';
const memo = (id: string, x: number, y: number) =>
  card(id, 'voiceMemo', { x, y, w: 290, h: 150, r: 0, title: `Zq${id}`, ready: true });
const video = (id: string, x: number, y: number) => card(id, 'video', { x, y, w: 280, h: 190, r: 0, title: `Zq${id}` });
const boards = [
  board('ba', {
    v: BOARD_FORMAT,
    name: A,
    view: { x: 0, y: 0, z: 1 },
    cards: [
      memo('m1', 300, 100),
      memo('m2', 620, 100),
      memo('m3', 940, 100),
      memo('m4', 300, 290),
      video('v1', 940, 290),
      video('v2', 620, 290),
    ],
  }),
  board('bb', {
    v: BOARD_FORMAT,
    name: B,
    view: { x: 0, y: 0, z: 1 },
    cards: [
      card('n1', 'note', { x: 300, y: 100, w: 220, h: 140, r: 0, color: 'butter', name: 'Plain', text: 'words' }),
    ],
  }),
];
const l = await launch({ boards, open: 'ba', flags: FAKE_DEVICES, prepare: watchStreams });
const { page } = l;

const el = (id: string, selector: string) => page.locator(`#cards [data-id="${id}"] ${selector}`);
const fileOf = (id: string): { cards: Record<string, unknown>[] } =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
const inFile = (board: string, id: string) => fileOf(board).cards.find(c => c.id === id);
const row = (name: string) => page.locator('#boards .board-row', { hasText: name });
const onBoard = (id: string) => page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, id);
const running = () => page.evaluate(() => window.__fenmyr.recordingsRunning());
const selected = () => page.evaluate(() => window.__fenmyr.sel);
const dialogs = () => page.locator('.tdlg-wrap').count();
const asked = () => page.waitForSelector('#recLeave');
const closed = () => page.waitForFunction(() => !document.getElementById('recLeave'));
const recState = (id: string) =>
  page.evaluate(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return c?.type === 'voiceMemo' || c?.type === 'video' ? { rec: c.rec === true, src: !!c.src } : null;
  }, id);
const recordingCards = () =>
  page.evaluate(
    () => window.__fenmyr.curBoard()?.cards.filter(c => c.type === 'voiceMemo' || c.type === 'video').length ?? 0,
  );
const startMemo = async (id: string) => {
  await el(id, '[data-act="memo-start"]').click();
  await memoRecording(page, id);
};
const startVideo = async (id: string) => {
  await el(id, '[data-act="vd-start"]').click();
  await videoRecording(page, id);
};
const words = async () => ({
  heading: await page.locator('#recLeave h3').textContent(),
  line: await page.locator('#recLeave .pn-say').textContent(),
  buttons: await page.locator('#recLeave button').allTextContents(),
  focus: await page.evaluate(() => document.activeElement?.getAttribute('data-leave')),
});
const goBack = async () => {
  await row(A).click();
  await onBoard('ba');
};
const noRecording = async (what: string) => {
  assert.deepStrictEqual(await running(), [], `${what}: nothing is listed as recording`);
  assert.strictEqual(await openTracks(page), 0, `${what}: every microphone and camera track has ended`);
};
// the other board is open, A's file holds what was recorded, and the other board has no recording on it
const leftWith = async (saved: string[], what: string) => {
  await onBoard('bb');
  for (const id of saved) {
    const { src, poster } = inFile('ba', id) ?? {};
    assert.match(
      String(src),
      /^fenmyrmedia:/,
      `${what}: the file of board A holds the address of the recording of ${id}`,
    );
    // a video's still is a file too; a memo has none
    if (poster) assert.match(String(poster), /^fenmyrmedia:.+\.jpg$/, `${what}: and of its still`);
  }
  await noRecording(what);
  assert.strictEqual(await recordingCards(), 0, `${what}: the open board has no memo or video card`);
  assert.strictEqual(
    fileOf('bb').cards.filter(c => c.type === 'voiceMemo' || c.type === 'video').length,
    0,
    `${what}: the file of board B has none either`,
  );
};

async function memoStays() {
  await startMemo('m1');
  await row(B).click();
  await asked();
  assert.deepStrictEqual(
    await words(),
    {
      heading: 'A voice memo is still recording',
      line: 'Leaving this board stops it and saves what’s been recorded to its card.',
      buttons: ['Keep recording', `Stop and open “${B}”`],
      focus: 'keep',
    },
    'one memo: the question, and focus on Keep recording',
  );
  await page.keyboard.press('Escape');
  await closed();
  assert.strictEqual(await page.evaluate(() => window.__fenmyr.curBoard()?.id), 'ba', 'Escape stays on the board');
  assert.deepStrictEqual(await running(), [{ card: 'm1', board: 'ba', kind: 'voiceMemo' }], 'and it still records');
  assert.deepStrictEqual(await recState('m1'), { rec: true, src: false }, 'on its card');
  assert.deepStrictEqual(await selected(), ['m1'], 'with its card selected');
}

async function memoLeaves() {
  await row(B).click();
  await asked();
  await page.locator('#recLeave [data-leave="stop"]').click();
  await leftWith(['m1'], 'Stop and open, a memo');
  await closed();
}

async function videoStays() {
  await goBack();
  await startVideo('v1');
  await row(B).click();
  await asked();
  assert.strictEqual((await words()).heading, 'A video is still recording', 'one video: the question');
  await page.locator('#recLeave [data-leave="keep"]').click();
  await closed();
  assert.strictEqual(await page.evaluate(() => window.__fenmyr.curBoard()?.id), 'ba', 'Keep recording stays');
  assert.deepStrictEqual(await running(), [{ card: 'v1', board: 'ba', kind: 'video' }], 'and it still records');
  assert.deepStrictEqual(await selected(), ['v1'], 'with its card selected');
  await row(B).click();
  await asked();
  await page.locator('#recLeave [data-leave="stop"]').click();
  await leftWith(['v1'], 'Stop and open, a video');
  assert.ok((await streamsOpened(page, 'video')) >= 1, 'the camera was opened, so its tracks were checked');
}

async function bothLeave() {
  await goBack();
  await startMemo('m2');
  await startVideo('v2');
  await row(B).click();
  await asked();
  const said = await words();
  assert.strictEqual(said.heading, '2 recordings are still running', 'two: the question');
  assert.strictEqual(
    said.line,
    'Leaving this board stops them and saves what’s been recorded to their cards.',
    'and its line',
  );
  await page.locator('#recLeave [data-leave="stop"]').click();
  await leftWith(['m2', 'v2'], 'Stop and open, both');
}

async function sameBoard() {
  await goBack();
  await startMemo('m3');
  const answer = await page.evaluate(() => window.__fenmyr.openBoard('ba'));
  assert.strictEqual(answer, true, 'opening the open board says it opened');
  assert.strictEqual(await dialogs(), 0, 'and asks nothing');
  assert.deepStrictEqual(await running(), [{ card: 'm3', board: 'ba', kind: 'voiceMemo' }], 'the recording goes on');
  assert.deepStrictEqual(await recState('m3'), { rec: true, src: false }, 'on the card it began on');
}

async function oneQuestion() {
  await row(B).click();
  await asked();
  const second = await page.evaluate(() => window.__fenmyr.openBoard('bb'));
  assert.strictEqual(second, false, 'a second way out while the question is up says it stayed');
  assert.strictEqual(await dialogs(), 1, 'and the one question stays');
  await page.locator('#recLeave [data-leave="keep"]').click();
  await closed();
  assert.deepStrictEqual(await running(), [{ card: 'm3', board: 'ba', kind: 'voiceMemo' }], 'the recording goes on');
  await el('m3', '[data-act="memo-stop"]').click();
  await page.waitForFunction(() => window.__fenmyr.recordingsRunning().length === 0);
}

async function deleteDiscards() {
  await startMemo('m4');
  await row(A).click({ button: 'right' });
  await page.locator('#rowMenu [data-m="del"]').click();
  // the menu widens as it turns into the question, and the lag run holds that back, so the press waits for it to land
  await still(page);
  await page.locator('#rowMenu [data-m="yes"]').click();
  // the question would hold the other board back, and this waits for it
  await onBoard('bb');
  assert.strictEqual(await dialogs(), 0, 'deleting the open board asks nothing');
  await noRecording(`deleting a board that records`);
  assert.strictEqual(await recordingCards(), 0, 'the board that opened has no memo card');
  // the other board opens first and the file is deleted after it, by a call the host answers when it gets to it
  await eventually(() => fs.existsSync(path.join(l.data, 'fenmyr', 'boards', 'ba.json')), false, {
    label: 'the file of the deleted board',
  });
}

try {
  await memoStays();
  await memoLeaves();
  await videoStays();
  await bothLeave();
  await sameBoard();
  await oneQuestion();
  await deleteDiscards();
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('RECORDING LEAVE OK');
} finally {
  await l.close();
}
