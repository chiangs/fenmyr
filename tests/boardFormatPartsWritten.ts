// Writing out a memo and a video fills `transcript`: what is heard lands there and nothing lands as text, a clip with no words
// leaves it empty with a reason, and the board file holds both. A board saved in format 6, as the build before this one wrote
// it, draws its font, memo and video and saves them under their new names. The rest of what the app does with them is
// tests/boardFormatPartsPage.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { silentWav } from './support/silentWav.ts';
import { board, byId, card } from './support/zipKit.ts';

const SOUND = silentWav(8000);
const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
const has = (c: Record<string, unknown>, ...keys: string[]) => keys.map(k => k in c);

// writing out a memo and a video fills `transcript`: what is heard lands there, nothing lands as text, and a clip with no
// words leaves it empty with a reason
const waiting = board('b2', {
  cards: [
    at('au', 'audio', 60, 100, 290, 150, { title: 'Zqmemo', src: SOUND, dur: 1, needTx: true }),
    at('vd', 'video', 400, 100, 360, 246, { title: 'Zqvideo', src: SOUND, dur: 1, needTx: true }),
    at('quiet', 'audio', 60, 400, 290, 150, { title: 'Zqquiet', src: SOUND, dur: 1, needTx: true }),
    at('vdw', 'video', 400, 400, 360, 246, {
      title: 'Zqdone',
      src: SOUND,
      dur: 1,
      txShown: true,
      transcript: 'Zqalready',
    }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const w = await launch({ boards: [waiting], open: 'b2', claude: true });
try {
  const there = (id: string) =>
    w.page.evaluate(
      id => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards.find(c => c.id === id) ?? null)),
      id,
    );
  await w.page.evaluate(() => {
    let n = 0;
    window.Fenmyr.transcribe = async () => ['Zqheard in the memo', 'Zqheard in the video', ''][n++] ?? '';
  });
  await w.page.locator('#cards [data-id="au"] [data-act="memo-tx"]').click();
  await w.page.waitForFunction(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'au');
    return c?.type === 'voiceMemo' && c.transcript === 'Zqheard in the memo';
  });
  assert.deepStrictEqual(
    [
      await there('au').then(c => has(c, 'text', 'needTx')),
      await w.page.locator('#cards [data-id="au"] .memo-tx').textContent(),
    ],
    [[false, true], 'Zqheard in the memo'],
    'writing out a memo stores what was heard as transcript, and draws it',
  );
  await w.page.locator('#cards [data-id="vd"] .vd-txb').click();
  await w.page.waitForFunction(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'vd');
    return c?.type === 'video' && c.transcript === 'Zqheard in the video';
  });
  assert.deepStrictEqual(
    [
      await there('vd').then(c => has(c, 'text')),
      await w.page.locator('#cards [data-id="vd"] .vd-txt-body').textContent(),
    ],
    [[false], 'Zqheard in the video'],
    'and so does writing out a video',
  );
  await w.page.locator('#cards [data-id="quiet"] [data-act="memo-tx"]').click();
  await w.page.waitForFunction(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'quiet');
    return c?.type === 'voiceMemo' && !!c.txNote;
  });
  assert.deepStrictEqual(
    await there('quiet').then(c => [c.transcript, has(c, 'text'), c.txNote]),
    ['', [false], "I couldn't make out any words in that one."],
    'a clip with no words has an empty transcript and says why, with no text',
  );
  await w.page.locator('#cards [data-id="vdw"] .vd-txb').click();
  await still(w.page);
  assert.deepStrictEqual(
    await there('vdw').then(c => [c.transcript, c.txNote]),
    ['Zqalready', undefined],
    'writing out a video that already has its words does nothing, and leaves them as they are',
  );
  await w.page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const file = JSON.parse(fs.readFileSync(path.join(w.data, 'fenmyr', 'boards', 'b2.json'), 'utf8'));
  assert.deepStrictEqual(
    [
      byId(file, 'au').transcript,
      byId(file, 'vd').transcript,
      ['au', 'vd', 'quiet'].some(id => 'text' in byId(file, id)),
    ],
    ['Zqheard in the memo', 'Zqheard in the video', false],
    'and the board file holds both transcripts, with no text',
  );
  assert.deepStrictEqual(w.errors, [], 'the page raised no error');
} finally {
  await w.close();
}

// a board saved in format 6, as the build before this one wrote it, draws its font, memo and video, and saves them renamed
const six = board('b6', {
  v: 6,
  cards: [
    at('f', 'font', 60, 100, 300, 210, { font: 'Figtree', text: 'Zqsixsample' }),
    at('au', 'audio', 400, 100, 290, 150, { title: 'Zqmemo', text: 'Zqsixmemo', src: SOUND, dur: 1 }),
    at('vd', 'video', 730, 100, 360, 366, { title: 'Zqvideo', text: 'Zqsixvideo', txShown: true, src: SOUND, dur: 1 }),
    at('bt', 'title', 60, 360, 320, 50, { text: 'Zqsixbig' }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const k = await launch({ boards: [six], open: 'b6' });
try {
  assert.deepStrictEqual(
    await Promise.all([
      ...[
        ['f', '.fs-sample'],
        ['au', '.memo-tx'],
        ['vd', '.vd-txt-body'],
        ['bt', '.text'],
      ].map(([id, selector]) =>
        k.page.evaluate(
          ([id, selector]) => document.querySelector(`#cards [data-id="${id}"] ${selector}`)?.textContent ?? null,
          [id, selector] as const,
        ),
      ),
    ]),
    ['Zqsixsample', 'Zqsixmemo', 'Zqsixvideo', 'Zqsixbig'],
    'a format 6 board draws a font’s sample, a memo’s words, a video’s and a big title’s',
  );
  await k.page.locator('#cards [data-id="f"] .fs-sample').dblclick();
  await k.page.keyboard.press('Control+End');
  await k.page.keyboard.type(' moved');
  await k.page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await k.page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const file = JSON.parse(fs.readFileSync(path.join(k.data, 'fenmyr', 'boards', 'b6.json'), 'utf8'));
  assert.deepStrictEqual(
    [
      file.v,
      byId(file, 'f').sample,
      byId(file, 'au').transcript,
      byId(file, 'vd').transcript,
      byId(file, 'bt').text,
      ['f', 'au', 'vd'].some(id => 'text' in byId(file, id)),
    ],
    [BOARD_FORMAT, 'Zqsixsample moved', 'Zqsixmemo', 'Zqsixvideo', 'Zqsixbig', false],
    'and the file it saves says the current format, holds them under their new names, and keeps a big title’s text',
  );
  assert.deepStrictEqual(k.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT PARTS WRITTEN OK');
} finally {
  await k.close();
}
