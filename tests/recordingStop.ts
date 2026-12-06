// What records is listed in one place (src/web/media/recordings.ts), and stopping them all resolves only once each card
// holds its recording: a memo that records, is paused or is still counting in, and a video that records, is counting in
// or is being saved. Throwing them away saves nothing. Every microphone and camera the page opens is wrapped, so the test
// can see that none of them is left running. The devices are Chromium's fake ones.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { board, card } from './support/zipKit.ts';

declare global {
  interface Window {
    __streams?: MediaStream[];
  }
}

const memo = (id: string, x: number, y: number) =>
  card(id, 'voiceMemo', { x, y, w: 290, h: 150, r: 0, title: `Zq${id}`, ready: true });
const video = (id: string, x: number, y: number) => card(id, 'video', { x, y, w: 280, h: 190, r: 0, title: `Zq${id}` });
const boards = [
  board('ba', {
    v: BOARD_FORMAT,
    view: { x: 0, y: 0, z: 1 },
    cards: [
      memo('m1', 300, 100),
      memo('m2', 620, 100),
      memo('m3', 940, 100),
      memo('m4', 300, 290),
      memo('m5', 620, 290),
      memo('m6', 300, 480),
      video('v1', 940, 290),
      video('v2', 940, 520),
      video('v3', 620, 520),
    ],
  }),
];
const l = await launch({
  boards,
  open: 'ba',
  flags: ['--use-fake-device-for-media-stream'],
  // every stream the page opens goes on a list, before the app's own code runs
  prepare: async context => {
    await context.addInitScript(() => {
      const devices = navigator.mediaDevices;
      if (!devices) return;
      window.__streams = [];
      const real = devices.getUserMedia.bind(devices);
      devices.getUserMedia = async constraints => {
        const stream = await real(constraints);
        window.__streams?.push(stream);
        return stream;
      };
    });
  },
});
const { page } = l;

const el = (id: string, selector: string) => page.locator(`#cards [data-id="${id}"] ${selector}`);
const fileOf = (id: string): { cards: Record<string, unknown>[] } =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
// the board is written once Fenmyr says so, so a file is read only after this
const written = () =>
  page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, { polling: 50 });
const inFile = (id: string) => fileOf('ba').cards.find(c => c.id === id);
const stateOf = (id: string) =>
  page.evaluate(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return c?.type === 'voiceMemo' || c?.type === 'video'
      ? { rec: c.rec === true, src: !!c.src, ready: c.ready === true, paused: c.paused === true }
      : null;
  }, id);
const running = () => page.evaluate(() => window.__fenmyr.recordingsRunning());
const stopAll = () => page.evaluate(() => window.__fenmyr.stopRecordings());
// the tracks of every stream the page has opened so far that have not ended, and how many streams there have been
const open = () =>
  page.evaluate(
    () => (window.__streams ?? []).flatMap(s => s.getTracks()).filter(t => t.readyState !== 'ended').length,
  );
const opened = (kind: 'audio' | 'video') =>
  page.evaluate(
    kind =>
      (window.__streams ?? []).filter(s => (kind === 'audio' ? s.getAudioTracks() : s.getVideoTracks()).length).length,
    kind,
  );
const memoRecording = (id: string) =>
  page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return c?.type === 'voiceMemo' && c.rec === true && !c.starting && !c.count;
  }, id);
const counting = (id: string) =>
  page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return (c?.type === 'voiceMemo' || c?.type === 'video') && c.rec === true && !!c.count;
  }, id);
const videoRecording = async (id: string) => {
  await page.waitForFunction(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    const time = document.querySelector(`#cards [data-id="${id}"] .vd-rtime`)?.textContent;
    return c?.type === 'video' && c.rec === true && !c.count && !!time && time !== '0:00';
  }, id);
};
const startMemo = async (id: string) => {
  await el(id, '[data-act="memo-start"]').click();
};
const startVideo = async (id: string) => {
  await el(id, '[data-act="vd-start"]').click();
};
const nothingRunning = async (what: string) => {
  assert.deepStrictEqual(await running(), [], `${what}: nothing is listed as recording`);
  assert.strictEqual(await open(), 0, `${what}: every microphone and camera track has ended`);
};
const recorded = async (id: string, what: string) => {
  assert.deepStrictEqual(await stateOf(id), { rec: false, src: true, ready: false, paused: false }, what);
  await nothingRunning(what);
  await written();
  assert.ok(inFile(id)?.src, `${what}: the board file holds the recording`);
};

async function memoRecords() {
  await startMemo('m1');
  await memoRecording('m1');
  assert.deepStrictEqual(
    await running(),
    [{ card: 'm1', board: 'ba', kind: 'voiceMemo' }],
    'a memo is listed once it starts',
  );
  await stopAll();
  await recorded('m1', 'a recording memo');
}

async function memoPaused() {
  await startMemo('m2');
  await memoRecording('m2');
  await el('m2', '[data-act="memo-pause"]').click();
  await page.waitForFunction(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'm2');
    return c?.type === 'voiceMemo' && c.paused === true;
  });
  await stopAll();
  await recorded('m2', 'a paused memo');
}

async function memoCounting() {
  await startMemo('m3');
  await counting('m3');
  assert.strictEqual((await running()).length, 1, 'a memo is listed in its countdown');
  await stopAll();
  assert.deepStrictEqual(await stateOf('m3'), { rec: false, src: false, ready: true, paused: false }, 'back to ready');
  await nothingRunning('a memo stopped in its countdown');
  await written();
  assert.ok(!inFile('m3')?.src, 'and it has no recording');
}

async function videoRecords() {
  await startVideo('v1');
  await videoRecording('v1');
  assert.deepStrictEqual(
    await running(),
    [{ card: 'v1', board: 'ba', kind: 'video' }],
    'a video is listed once it starts',
  );
  await stopAll();
  await recorded('v1', 'a recording video');
  assert.ok((await opened('video')) >= 1, 'the camera was opened, so its tracks were checked');
}

async function videoCounting() {
  await startVideo('v2');
  await counting('v2');
  assert.strictEqual((await running()).length, 1, 'a video is listed in its countdown');
  await stopAll();
  assert.deepStrictEqual(await stateOf('v2'), { rec: false, src: false, ready: true, paused: false }, 'back to ready');
  await nothingRunning('a video stopped in its countdown');
}

async function memoDiscarded() {
  await startMemo('m4');
  await memoRecording('m4');
  await page.evaluate(() => window.__fenmyr.discardRecordings());
  await nothingRunning('a discarded memo');
  assert.ok(!(await stateOf('m4'))?.src, 'it has no recording');
  // a write of the board after it: a late stop handler would have put the recording on the card by now
  await page.evaluate(() => window.__fenmyr.changeBoard('ba', () => true));
  await written();
  assert.ok(!inFile('m4')?.src, 'and the board file has none either');
}

async function memoButton() {
  await startMemo('m5');
  await memoRecording('m5');
  await el('m5', '[data-act="memo-stop"]').click();
  await page.waitForFunction(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'm5');
    return c?.type === 'voiceMemo' && c.rec === false && !!c.src && window.__fenmyr.recordingsRunning().length === 0;
  });
  await recorded('m5', 'the memo’s own Stop button');
}

// a stop that is already on its way is waited for, not mistaken for a stop before it began
async function memoStoppedTwice() {
  await startMemo('m6');
  await memoRecording('m6');
  await page.evaluate(async () => {
    document
      .querySelector('#cards [data-id="m6"] [data-act="memo-stop"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await window.__fenmyr.stopRecordings();
  });
  await recorded('m6', 'a memo stopped by its button and at once by the list');
}

async function videoStoppedTwice() {
  await startVideo('v3');
  await videoRecording('v3');
  const during = await page.evaluate(async () => {
    document
      .querySelector('#cards [data-id="v3"] [data-act="vd-stop"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    // once the recorder has stopped, the camera is off and the video is on its way to the card
    await new Promise<void>(done => {
      const look = () => {
        const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'v3');
        if (c?.type === 'video' && c.saving) done();
        else setTimeout(look, 0);
      };
      look();
    });
    const listed = window.__fenmyr.recordingsRunning().length;
    await window.__fenmyr.stopRecordings();
    return listed;
  });
  assert.strictEqual(during, 1, 'a video being saved is still listed');
  await recorded('v3', 'a video stopped while it is being saved');
}

try {
  await memoRecords();
  await memoPaused();
  await memoCounting();
  await videoRecords();
  await videoCounting();
  await memoDiscarded();
  await memoButton();
  await memoStoppedTwice();
  await videoStoppedTwice();
  assert.ok((await opened('audio')) >= 9, 'the microphone was opened for each, so its tracks were checked');
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('RECORDING STOP OK');
} finally {
  await l.close();
}
