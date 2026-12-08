// What the app does with a font's sample, a voice memo's words and a video's, stored as `sample` and `transcript` (format 6
// to 7): a board of format 1 draws each of them and holds them under the new names, with a big title's, a shape's and a
// text's words still `text`; the font's sample and the memo's words are edited in place, as are the three that stay text;
// Turn into notes sends the words and Copy puts a video's on the clipboard; Find matches each; Unsorted shows a font's
// sample; the board file keeps them, and so does a zip; a copy and a template of format 6 are upgraded when pasted or used.
// Writing a memo and a video out is tests/boardFormatPartsWritten.ts, Myra's side is tests/boardFormatPartsMyra.ts, and the
// step on its own is tests/boardFormatParts.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { reveal } from './support/reveal.ts';
import { still } from './support/settled.ts';
import { silentWav } from './support/silentWav.ts';
import { board, byId, card, dialogsAnswer, rec } from './support/zipKit.ts';
import { exportRow, importFromHome, readBoards, saidSaved } from './support/zipUi.ts';

const SOUND = silentWav(8000);

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
// in format 1, as a board written before any of this: no v, and every one of these words held as text
const onPage = board('b1', {
  name: 'Parts',
  cards: [
    at('f1', 'font', 60, 100, 300, 210, { font: 'Figtree', text: 'Zqsample' }),
    at('au', 'audio', 400, 100, 290, 150, { title: 'Zqmemo', text: 'Zqmemowords', src: SOUND, dur: 1 }),
    at('vd', 'video', 730, 100, 360, 366, {
      title: 'Zqvideo',
      text: 'Zqvideowords',
      txShown: true,
      src: SOUND,
      dur: 1,
    }),
    at('bt', 'title', 60, 360, 320, 50, { text: 'Zqbig' }),
    at('sh', 'shape', 60, 440, 160, 160, { shape: 'rect', text: 'Zqshape' }),
    at('tx', 'text', 260, 440, 220, 24, { text: 'Zqloose' }),
    at('d1', 'doc', 520, 500, 240, 52, { text: 'Zqdoc', body: '' }),
  ],
  tray: [at('tf', 'font', 0, 0, 300, 210, { font: 'Figtree', text: 'Zqtraysample' })],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page, app } = l;
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const stored = async (id: string) => (await cardsOnPage()).find(c => c.id === id) ?? {};
const has = (c: Record<string, unknown>, ...keys: string[]) => keys.map(k => k in c);
const drawn = (id: string, selector: string) =>
  page.evaluate(
    ([id, selector]) => document.querySelector(`#cards [data-id="${id}"] ${selector}`)?.textContent ?? null,
    [id, selector] as const,
  );
const blur = () =>
  page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
async function search(q: string) {
  await page.keyboard.press('Control+f');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await page.fill('#mcInput', `/find ${q}`);
  await page.press('#mcInput', 'Enter');
  await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
  await still(page);
  return page.evaluate(() => ({
    count: document.getElementById('fbCount')?.textContent ?? '',
    cur: [...document.querySelectorAll('#cards .card.find-cur')].flatMap(e =>
      e instanceof HTMLElement ? e.dataset.id : [],
    ),
  }));
}
const leaveFind = async () => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('findBar')?.checkVisibility());
  await still(page);
};
const editIn = async (id: string, selector: string, words: string) => {
  // one click selects the card and a second on its words starts typing there, as a person does
  const box = await page.locator(`#cards [data-id="${id}"] ${selector}`).boundingBox();
  assert.ok(box, `the words of ${id} are on the page`);
  for (let n = 0; n < 2; n++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 20 });
  await page.waitForFunction(id => window.__fenmyr.editing === id, id);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(words);
  await blur();
  await still(page);
};
const saved = () =>
  page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, { polling: 50 });
try {
  // a format 1 board draws each of them, and holds them under their new names
  assert.deepStrictEqual(
    [
      await drawn('f1', '.fs-sample'),
      await drawn('au', '.memo-tx'),
      await drawn('vd', '.vd-txt-body'),
      await drawn('bt', '.text'),
      await drawn('sh', '.text'),
      await drawn('tx', '.text'),
    ],
    ['Zqsample', 'Zqmemowords', 'Zqvideowords', 'Zqbig', 'Zqshape', 'Zqloose'],
    'a format 1 board draws a font’s sample, a memo’s words, a video’s, and a big title’s, a shape’s and a text’s',
  );
  assert.deepStrictEqual(
    (await Promise.all(['f1', 'au', 'vd', 'bt', 'sh', 'tx'].map(stored))).map(c => [
      c.sample,
      c.transcript,
      c.text,
      has(c, 'text'),
    ]),
    [
      ['Zqsample', undefined, undefined, [false]],
      [undefined, 'Zqmemowords', undefined, [false]],
      [undefined, 'Zqvideowords', undefined, [false]],
      [undefined, undefined, 'Zqbig', [true]],
      [undefined, undefined, 'Zqshape', [true]],
      [undefined, undefined, 'Zqloose', [true]],
    ],
    'the font holds a sample and no text, the memo and the video a transcript and no text, and the other three their text',
  );
  const inTray = await page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.tray[0] ?? null)));
  assert.deepStrictEqual([inTray?.sample, 'text' in inTray], ['Zqtraysample', false], 'a font in Unsorted too');
  assert.deepStrictEqual(
    await page.evaluate(() => [...document.querySelectorAll('#trayList .tray-item')].map(e => e.textContent)),
    ['Zqtraysample'],
    'Unsorted shows a font by its sample',
  );

  // the sample and the memo's words are edited in place, into their own parts
  await editIn('f1', '.fs-sample', 'Zqsample edited');
  assert.deepStrictEqual(
    [await drawn('f1', '.fs-sample'), (await stored('f1')).sample, has(await stored('f1'), 'text')],
    ['Zqsample edited', 'Zqsample edited', [false]],
    'a font’s sample is edited in place into sample, and writes no text',
  );
  await editIn('au', '.memo-tx', 'Zqmemowords edited');
  assert.deepStrictEqual(
    [await drawn('au', '.memo-tx'), (await stored('au')).transcript, has(await stored('au'), 'text')],
    ['Zqmemowords edited', 'Zqmemowords edited', [false]],
    'a memo’s words are edited in place into transcript, and write no text',
  );
  await editIn('bt', '.text', 'Zqbig edited');
  await editIn('sh', '.text', 'Zqshape edited');
  await editIn('tx', '.text', 'Zqloose edited');
  assert.deepStrictEqual(
    (await Promise.all(['bt', 'sh', 'tx'].map(stored))).map(c => [c.text, has(c, 'body', 'sample', 'transcript')]),
    [
      ['Zqbig edited', [false, false, false]],
      ['Zqshape edited', [false, false, false]],
      ['Zqloose edited', [false, false, false]],
    ],
    'and a big title’s, a shape’s and a text’s are edited in place into text, as before, with nothing else written',
  );

  // Turn into notes sends the words of a memo and of a video, and Copy puts a video's on the clipboard
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await page.evaluate(() => {
    const asked: string[] = [],
      copied: string[] = [];
    Reflect.set(window, '__asked', asked);
    Reflect.set(window, '__copied', copied);
    window.Fenmyr.ask = async prompt => {
      asked.push(prompt);
      return JSON.stringify({ say: 'ok' });
    };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (t: string) => {
          copied.push(t);
        },
      },
    });
  });
  const said = (key: '__asked' | '__copied') =>
    page.evaluate(key => {
      const list: unknown = Reflect.get(window, key);
      return Array.isArray(list) ? list.map(String) : [];
    }, key);
  await reveal(page, '#cards [data-id="au"] [data-act="memo-notes"]');
  await page.locator('#cards [data-id="au"] [data-act="memo-notes"]').click();
  await reveal(page, '#cards [data-id="vd"] [data-act="vd-notes"]');
  await page.locator('#cards [data-id="vd"] [data-act="vd-notes"]').click();
  await reveal(page, '#cards [data-id="vd"] [data-act="vd-copy"]');
  await page.locator('#cards [data-id="vd"] [data-act="vd-copy"]').click();
  await page.waitForFunction(() => {
    const asked: unknown = Reflect.get(window, '__asked'),
      copied: unknown = Reflect.get(window, '__copied');
    return Array.isArray(asked) && asked.length >= 2 && Array.isArray(copied) && copied.length >= 1;
  });
  const [aboutMemo, aboutVideo, ...rest] = await said('__asked');
  assert.deepStrictEqual(
    [aboutMemo?.includes('"Zqmemowords edited"'), aboutVideo?.includes('"Zqvideowords"'), rest.length],
    [true, true, 0],
    'Turn into notes asks Myra to make notes from a memo’s words and from a video’s, the words as they are stored',
  );
  assert.deepStrictEqual(await said('__copied'), ['Zqvideowords'], 'and Copy puts a video’s words on the clipboard');

  // a copy's text is the words the card says
  const copied = await page.evaluate(() =>
    ['f1', 'au', 'vd', 'bt'].map(id => {
      window.__fenmyr.selectOnly([id]);
      return window.__fenmyr.copyCards()?.text;
    }),
  );
  assert.deepStrictEqual(
    copied,
    ['Zqsample edited', 'Zqmemowords edited', 'Zqvideowords', 'Zqbig edited'],
    'a copy’s text is a font’s sample, a memo’s words, a video’s and a big title’s',
  );

  // Find matches each, as it draws them
  for (const [word, id] of [
    ['zqsample edited', 'f1'],
    ['zqmemowords edited', 'au'],
    ['zqvideowords', 'vd'],
    ['zqbig edited', 'bt'],
    ['zqshape edited', 'sh'],
    ['zqloose edited', 'tx'],
  ] as const) {
    const found = await search(word);
    assert.deepStrictEqual([found.count, found.cur], ['1 of 1', [id]], `Find matches “${word}” in ${id}`);
    await leaveFind();
  }

  // what the board file holds when saved
  await saved();
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir('boards'), 'b1.json'), 'utf8'));
  const inFile = (id: string) => byId(onDisk, id);
  assert.deepStrictEqual(
    [
      onDisk.v,
      inFile('f1').sample,
      inFile('au').transcript,
      inFile('vd').transcript,
      rec(onDisk.tray[0]).sample,
      inFile('bt').text,
      inFile('sh').text,
      inFile('tx').text,
      ['f1', 'au', 'vd'].some(id => 'text' in inFile(id)),
      'text' in rec(onDisk.tray[0]),
    ],
    [
      BOARD_FORMAT,
      'Zqsample edited',
      'Zqmemowords edited',
      'Zqvideowords',
      'Zqtraysample',
      'Zqbig edited',
      'Zqshape edited',
      'Zqloose edited',
      false,
      false,
    ],
    'the board file says its format, holds the sample and the two transcripts under their new names, and keeps the three texts',
  );

  // a zip keeps them: out, and in as a second board
  const zipPath = path.join(l.data, 'Parts.fenmyr.zip');
  await dialogsAnswer(app, zipPath, null);
  const dialog = await exportRow(page, 'Parts');
  await dialog.ok();
  await saidSaved(page, 'Parts');
  await importFromHome(app, page, zipPath, 'Parts 2');
  const copy = readBoards(l.data).find(b => b.id !== 'b1');
  assert.ok(copy, 'the zip came in as a board of its own');
  assert.deepStrictEqual(
    [
      copy.v,
      byId(copy, 'f1').sample,
      byId(copy, 'au').transcript,
      byId(copy, 'vd').transcript,
      byId(copy, 'bt').text,
      ['f1', 'au', 'vd'].some(id => 'text' in byId(copy, id)),
    ],
    [BOARD_FORMAT, 'Zqsample edited', 'Zqmemowords edited', 'Zqvideowords', 'Zqbig edited', false],
    'the board that came back from the zip holds the sample and the transcripts under their new names',
  );
  assert.deepStrictEqual(
    [await drawn('f1', '.fs-sample'), await drawn('au', '.memo-tx'), await drawn('vd', '.vd-txt-body')],
    ['Zqsample edited', 'Zqmemowords edited', 'Zqvideowords'],
    'and opens drawing them',
  );

  // a copy and a template of format 6 are upgraded, one of the current format is not
  await page.evaluate(id => window.__fenmyr.openBoard(id), 'b1');
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'b1');
  const cardsNow = async () => (await cardsOnPage()).length;
  const tpl = (v: number, more: Record<string, unknown>) => ({
    id: `t-${v}`,
    name: `Zq${v}`,
    mode: 'add',
    links: [],
    v,
    cards: [card('a', 'font', more), card('b', 'title', { text: 'Zqtplbig' })],
  });
  const usedAs = async (v: number, more: Record<string, unknown>) => {
    const before = await cardsNow();
    await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), tpl(v, more));
    return (await cardsOnPage()).slice(before).map(rec);
  };
  const fromSix = await usedAs(6, { font: 'Figtree', text: 'Zqtplold' });
  assert.deepStrictEqual(
    [fromSix[0]?.sample, has(rec(fromSix[0]), 'text'), fromSix[1]?.text],
    ['Zqtplold', [false], 'Zqtplbig'],
    'a format 6 template has its font’s sample moved, and its big title’s text left',
  );
  const fromNow = await usedAs(BOARD_FORMAT, { font: 'Figtree', sample: 'Zqtplnow', text: 'Zqstray' });
  assert.deepStrictEqual(
    [fromNow[0]?.sample, fromNow[0]?.text],
    ['Zqtplnow', 'Zqstray'],
    'one of the current format is not touched',
  );
  const keep = (v: number, more: Record<string, unknown>) =>
    page.evaluate(([clip]) => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), [
      { v, from: 'elsewhere', text: 'x', links: [], cards: [card('c', 'font', more)] },
    ] as const);
  const pasted = async (v: number, more: Record<string, unknown>) => {
    await keep(v, more);
    await page.reload();
    await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
    const before = await cardsNow();
    await page.evaluate(() => window.__fenmyr.pasteCards());
    return rec((await cardsOnPage()).slice(before)[0]);
  };
  const copySix = await pasted(6, { font: 'Figtree', text: 'Zqcopyold' });
  assert.deepStrictEqual(
    [copySix.sample, has(copySix, 'text')],
    ['Zqcopyold', [false]],
    'a format 6 copy has its font’s sample moved when pasted',
  );
  const copyNow = await pasted(BOARD_FORMAT, { font: 'Figtree', sample: 'Zqcopynow' });
  assert.deepStrictEqual(
    [copyNow.sample, has(copyNow, 'text')],
    ['Zqcopynow', [false]],
    'one of the current format is pasted as it is',
  );

  // a memo and a big title dropped on a doc bring their words into its body
  const drag = async (from: string, to: string) => {
    // a box read while the view still glides is not where the app maps the mouse
    await still(page);
    const a = await page.locator(`#cards [data-id="${from}"]`).boundingBox(),
      b = await page.locator(`#cards [data-id="${to}"]`).boundingBox();
    assert.ok(a && b, 'both cards are on the board');
    await page.mouse.move(a.x + a.width / 2, a.y + 12);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    await still(page);
  };
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await drag('au', 'd1');
  await drag('bt', 'd1');
  const docBody = String((await stored('d1')).body);
  assert.ok(docBody.includes('Zqmemowords edited'), 'a memo dropped on a doc brings its words');
  assert.ok(docBody.includes('Zqbig edited'), 'and a big title its text');

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT PARTS PAGE OK');
} finally {
  await l.close();
}
