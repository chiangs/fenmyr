// Closing Fenmyr, quitting it and Update now (in the update bar and in Settings → About) ask first while a voice memo
// records, in words for one recording and for several. Keep recording changes nothing: the app is still running, the
// question is gone and the memos record on. Stop saves each recording to its card before the app exits by itself or the
// update starts. The microphone is Chromium's fake one, and Update now is a stand-in that writes down it was called and
// refuses, so no installer ever starts.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { FAKE_DEVICES, memoRecording, openTracks, watchStreams } from './support/recordKit.ts';
import { catchRefusedClose } from './support/refusedClose.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const memo = (id: string, x: number) =>
  card(id, 'voiceMemo', { x, y: 100, w: 290, h: 150, r: 0, title: `Zq${id}`, ready: true });
const boards = [
  board('ba', {
    v: BOARD_FORMAT,
    name: 'Recording board',
    view: { x: 0, y: 0, z: 1 },
    cards: [memo('m1', 300), memo('m2', 620), memo('m3', 940)],
  }),
];
const CLOSE = {
  heading: 'A voice memo is still recording',
  line: 'Closing Fenmyr stops it and saves what’s been recorded to its card.',
  buttons: ['Keep recording', 'Stop and close Fenmyr'],
  focus: 'keep',
};
const CLOSE_BOTH = {
  ...CLOSE,
  heading: '2 recordings are still running',
  line: 'Closing Fenmyr stops them and saves what’s been recorded to their cards.',
};
const UPDATE = {
  ...CLOSE,
  line: 'Updating Fenmyr stops it and saves what’s been recorded to its card.',
  buttons: ['Keep recording', 'Stop and update'],
};
const UPDATE_BOTH = {
  ...UPDATE,
  heading: '2 recordings are still running',
  line: 'Updating Fenmyr stops them and saves what’s been recorded to their cards.',
};
// the host's answer to a newer release being there, as the update bar and Settings read it
const RELEASE = { release: true, behind: 1, since: '1.0.0', latest: 'v1.1.0', notes: [] };
const REFUSED = 'Stand-in: the update did not start.';

const startMemo = async (page: Page, id: string) => {
  await page.locator(`#cards [data-id="${id}"] [data-act="memo-start"]`).click();
  await memoRecording(page, id);
};
const asked = (page: Page) => page.waitForSelector('#recLeave');
const words = (page: Page) =>
  page.evaluate(() => ({
    heading: document.querySelector('#recLeave h3')?.textContent,
    line: document.querySelector('#recLeave .pn-say')?.textContent,
    buttons: [...document.querySelectorAll('#recLeave button')].map(b => b.textContent),
    focus: document.activeElement?.getAttribute('data-leave'),
  }));
const keep = async (page: Page) => {
  await page.locator('#recLeave [data-leave="keep"]').click();
  await page.waitForFunction(() => !document.getElementById('recLeave'));
};
const stop = (page: Page) => page.locator('#recLeave [data-leave="stop"]').click();
const running = (page: Page) => page.evaluate(() => window.__fenmyr.recordingsRunning());
const recordsOn = async (page: Page, ids: string[], what: string) => {
  const memos = ids.map(card => ({ card, board: 'ba', kind: 'voiceMemo' }));
  assert.deepStrictEqual(await running(page), memos, `${what}: they record on`);
  assert.strictEqual(await openTracks(page), ids.length, `${what}: their microphones are still open`);
};
const fileOf = (data: string): { cards: Record<string, unknown>[] } =>
  JSON.parse(fs.readFileSync(path.join(data, 'fenmyr', 'boards', 'ba.json'), 'utf8'));
const savedIn = (data: string, id: string) => fileOf(data).cards.find(c => c.id === id)?.src;

// the window's own close button, Ctrl+Q and the Mac menu's Quit are three ways into the same two things: the window is
// asked to close, or the app is asked to quit
async function closeAndQuit() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-close-'));
  const l = await launch({ boards, open: 'ba', flags: FAKE_DEVICES, prepare: watchStreams, data });
  const { page, app } = l;
  catchRefusedClose(page);
  let exited = false;
  app.on('close', () => {
    exited = true;
  });
  const stays = async (ids: string[], what: string) => {
    assert.strictEqual(await app.evaluate(() => 1), 1, `${what}: the app still answers`);
    assert.strictEqual(
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
      1,
      `${what}: its window is open`,
    );
    await recordsOn(page, ids, what);
  };
  try {
    await startMemo(page, 'm1');
    await page.evaluate(() => window.fenmyrWindow?.close());
    await asked(page);
    assert.deepStrictEqual(await words(page), CLOSE, 'closing the window: the question, with focus on Keep recording');
    await keep(page);
    await stays(['m1'], 'Keep recording, after closing the window');

    await startMemo(page, 'm2');
    await app.evaluate(({ app }) => app.quit());
    await asked(page);
    assert.deepStrictEqual(await words(page), CLOSE_BOTH, 'quitting with two memos: the question in the plural');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('recLeave'));
    await stays(['m1', 'm2'], 'Escape, after quitting');
    assert.strictEqual(savedIn(data, 'm1'), undefined, 'nothing was saved to the first card yet');
    assert.strictEqual(savedIn(data, 'm2'), undefined, 'or to the second');

    await app.evaluate(({ app }) => app.quit());
    await asked(page);
    assert.deepStrictEqual(l.errors, [], 'the page raised no error');
    const gone = app.waitForEvent('close');
    await stop(page);
    await gone;
    for (const id of ['m1', 'm2'])
      assert.ok(
        savedIn(data, id),
        `Stop and close Fenmyr: the file holds the recording of ${id}, and the app has exited by itself`,
      );
  } finally {
    // a close that nothing answered would hang app.close(), so the app is ended outright
    if (!exited) app.process().kill('SIGKILL');
    fs.rmSync(data, { recursive: true, force: true });
  }
}

async function updateNow() {
  const l = await launch({ boards, open: 'ba', flags: FAKE_DEVICES, prepare: watchStreams });
  const { page } = l;
  const pressed = () => page.evaluate((): unknown => Reflect.get(window, '__pressed'));
  const text = async (selector: string) => (await page.textContent(selector)) ?? '';
  try {
    await page.evaluate(
      ([release, refused]) => {
        const pressed: unknown[] = [];
        Reflect.set(window, '__pressed', pressed);
        Reflect.set(Fenmyr, 'updateCheck', async () => release);
        Reflect.set(Fenmyr, 'updateNow', async (channel: unknown) => {
          pressed.push(channel);
          throw new Error(String(refused));
        });
      },
      [RELEASE, REFUSED] as const,
    );
    await startMemo(page, 'm1');
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="about"]');
    await page.click('#suCheck');
    await page.waitForSelector('#suGo:not([hidden])');
    await still(page);

    const aboutSays = await text('#suSub');
    await page.click('#suGo');
    await asked(page);
    assert.deepStrictEqual(await words(page), UPDATE, 'Update now in Settings: the question');
    assert.strictEqual(await page.locator('#suGo').isDisabled(), false, 'its button waits for the answer');
    await keep(page);
    assert.deepStrictEqual(await pressed(), [], 'Keep recording: nothing was asked of the host');
    assert.strictEqual(await text('#suSub'), aboutSays, 'and Settings still says what it said');
    await recordsOn(page, ['m1'], 'Keep recording, after Update now in Settings');

    await page.click('#setClose');
    await page.waitForSelector('#upBar:not([hidden]) #ubGo:not([hidden])');
    await still(page);
    const barSays = await text('#ubText');
    await page.click('#ubGo');
    await asked(page);
    assert.deepStrictEqual(await words(page), UPDATE, 'Update now in the bar: the question');
    assert.strictEqual(await page.locator('#ubGo').isDisabled(), false, 'its button waits for the answer');
    await keep(page);
    assert.deepStrictEqual(await pressed(), [], 'Keep recording: nothing was asked of the host');
    assert.strictEqual(await text('#ubText'), barSays, 'and the bar still says what it said');
    assert.strictEqual(await text('#ubGo'), 'Update now', 'with its button as it was');
    await recordsOn(page, ['m1'], 'Keep recording, after Update now in the bar');

    await page.click('#ubGo');
    await asked(page);
    await stop(page);
    await page.waitForFunction(() => Reflect.get(window, '__pressed')?.length === 1);
    assert.ok(savedIn(l.data, 'm1'), 'Stop and update, in the bar: the file held the recording when the update began');
    assert.strictEqual(await text('#ubText'), REFUSED, 'the bar says what the update answered');
    assert.deepStrictEqual(await running(page), [], 'nothing records');
    assert.strictEqual(await openTracks(page), 0, 'and the microphone is off');

    await startMemo(page, 'm2');
    await startMemo(page, 'm3');
    await page.click('#gearBtn');
    await page.click('#suGo');
    await asked(page);
    assert.deepStrictEqual(
      await words(page),
      UPDATE_BOTH,
      'Update now in Settings with two memos: the question in the plural',
    );
    await stop(page);
    await page.waitForFunction(() => Reflect.get(window, '__pressed')?.length === 2);
    for (const id of ['m2', 'm3'])
      assert.ok(
        savedIn(l.data, id),
        `Stop and update, in Settings: the file held the recording of ${id} when the update began`,
      );
    assert.strictEqual(await text('#suSub'), REFUSED, 'Settings says what the update answered');
    assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  } finally {
    // a recording left by a failed check would make the quit ask, and the close wait for an answer
    await page.evaluate(() => window.__fenmyr.discardRecordings()).catch(() => {});
    // nothing records now, so this quits at once, as every other test's teardown does
    await l.close();
  }
}

await closeAndQuit();
await updateNow();
console.log('RECORDING CLOSE OK');
