// What the app does with a note's words, stored as `body` (format 5 to 6): a board of format 1 or 5 draws each note, plain and
// rich, from them, and holds them as body, with a big title's words still text; they are edited in place; Tab walks a note's
// title, words and label as it did; Layers and Unsorted call a note by them; Find matches them as they are drawn, not as
// they are written; the board file keeps them; a copy and a template of format 5 are upgraded when pasted or used; and a note
// dropped on a doc brings them. Myra's side is tests/boardFormatBodyMyra.ts, and the zip's is tests/zipRoundTrip.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, byId, card, rec } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
// in format 1, as a board written before any of this: no v, a note's title as name, its words as text, its pill as tagText
const onPage = board('b1', {
  cards: [
    at('n1', 'note', 60, 140, 260, 150, { name: 'Zqnote', text: 'Zqwords', tagText: 'Zqpill', color: 'butter' }),
    at('n2', 'note', 360, 140, 260, 150, { text: 'Zqplain', color: 'mint' }),
    at('rn', 'note', 660, 140, 260, 150, { text: 'Zq **bold** end\n- Zqpoint', rich: true, color: 'sky' }),
    at('bt', 'title', 960, 140, 320, 50, { text: 'Zqbig' }),
    at('d1', 'doc', 60, 420, 240, 52, { text: 'Zqdoc', body: 'Zqdocbody' }),
    at('g1', 'note', 660, 420, 200, 100, { name: 'Zqg1', text: 'Zqgrouped', group: 'G1' }),
    at('g2', 'note', 900, 420, 200, 100, { name: 'Zqg2', text: 'Zqmates', group: 'G1' }),
  ],
  tray: [at('tn', 'note', 0, 0, 220, 140, { text: 'Zqtraywords' })],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page } = l;
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const stored = async (id: string) => (await cardsOnPage()).find(c => c.id === id) ?? {};
const has = (c: Record<string, unknown>, ...keys: string[]) => keys.map(k => k in c);
const drawn = (id: string, selector = '.note-body') =>
  page.evaluate(
    ([id, selector]) => document.querySelector(`#cards [data-id="${id}"] ${selector}`)?.textContent ?? null,
    [id, selector] as const,
  );
const blur = () =>
  page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
const where = () =>
  page.evaluate(() => {
    const e = document.activeElement;
    const id = e?.closest('.card')?.getAttribute('data-id');
    if (!e || !id) return 'outside';
    if (e.matches('.note-title')) return `${id}:title`;
    if (e.matches('.card-label')) return `${id}:label`;
    return e.matches('.card-content > .note-body') ? `${id}:body` : 'outside';
  });
const layerNames = () =>
  page.evaluate(() => [...document.querySelectorAll('#layers .ly-n')].map(e => e.textContent ?? ''));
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
const startAtBody = async (id: string) => {
  await page.locator(`#cards [data-id="${id}"] .note-body`).dblclick();
  await page.waitForFunction(id => window.__fenmyr.editing === id && document.activeElement?.matches('.note-body'), id);
};
const stop = async () => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
  await still(page);
};
const saved = () =>
  page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, { polling: 50 });
try {
  // a format 1 board draws each note from its words, and holds them as body
  assert.deepStrictEqual(
    await Promise.all([drawn('n1'), drawn('n2'), drawn('bt', '.text')]),
    ['Zqwords', 'Zqplain', 'Zqbig'],
    'a plain note and a big title of a format 1 board draw their words',
  );
  assert.deepStrictEqual(
    [await drawn('rn', '.note-body strong'), await drawn('rn', '.note-body li')],
    ['bold', 'Zqpoint'],
    'and a rich note draws its formatting and its list',
  );
  assert.deepStrictEqual(
    (await Promise.all(['n1', 'n2', 'rn', 'bt'].map(stored))).map(c => [c.body, c.text, has(c, 'name', 'tagText')]),
    [
      ['Zqwords', undefined, [false, false]],
      ['Zqplain', undefined, [false, false]],
      ['Zq **bold** end\n- Zqpoint', undefined, [false, false]],
      [undefined, 'Zqbig', [false, false]],
    ],
    'the notes hold their words as body, with no text, and the big title keeps its text',
  );
  assert.strictEqual((await stored('rn')).rich, true, 'a rich note is still rich');
  const inTray = await page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.tray[0] ?? null)));
  assert.deepStrictEqual([inTray?.body, 'text' in inTray], ['Zqtraywords', false], 'a note in Unsorted too');
  assert.deepStrictEqual(
    await page.evaluate(() => [...document.querySelectorAll('#trayList .tray-item')].map(e => e.textContent)),
    ['Zqtraywords'],
    'Unsorted shows a note by its words',
  );
  assert.ok((await layerNames()).includes('Zqplain'), 'Layers calls a note with no title by its words');
  assert.ok((await layerNames()).includes('Zqgrouped'), 'and a group of notes by the words of the first');

  // the words are edited in place, plain and rich, into body
  await startAtBody('n2');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Zqplain edited');
  await blur();
  await still(page);
  assert.deepStrictEqual(
    [await drawn('n2'), (await stored('n2')).body, has(await stored('n2'), 'text', 'rich')],
    ['Zqplain edited', 'Zqplain edited', [false, false]],
    'a plain note’s words are edited in place into body, and it stays plain',
  );
  await startAtBody('rn');
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' Zqmore');
  await blur();
  await still(page);
  assert.deepStrictEqual(
    [(await stored('rn')).body, (await stored('rn')).rich, has(await stored('rn'), 'text')],
    ['Zq **bold** end\n- Zqpoint Zqmore', true, [false]],
    'a rich note’s are edited into body in its markup, and it stays rich',
  );
  assert.strictEqual(await drawn('rn', '.note-body li'), 'Zqpoint Zqmore', 'and draw the same');

  // Tab walks the title, the words and the label, and what is typed in each lands in its own part
  await startAtBody('n1');
  const seen: string[] = [];
  for (const key of ['Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    seen.push(await where());
  }
  assert.deepStrictEqual(
    seen,
    ['n1:label', 'n1:body', 'n1:title'],
    'Tab goes from the words to the label, Shift+Tab back to the words and on to the title',
  );
  await page.keyboard.press('End');
  await page.keyboard.type('T');
  await page.keyboard.press('Tab');
  assert.strictEqual(await where(), 'n1:body', 'Tab from the title goes on to the words');
  await page.keyboard.type('W');
  await stop();
  assert.deepStrictEqual(
    [(await stored('n1')).title, (await stored('n1')).body, (await stored('n1')).label],
    ['ZqnoteT', 'ZqwordsW', 'Zqpill'],
    'what was typed in the title is its title and in the words their body, and the label is as it was',
  );

  // what the board holds when saved
  await saved();
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir('boards'), 'b1.json'), 'utf8'));
  const notes = [...onDisk.cards, ...onDisk.tray].map(rec).filter(c => c.type === 'note');
  assert.deepStrictEqual(
    [
      onDisk.v,
      byId(onDisk, 'n1').body,
      byId(onDisk, 'n2').body,
      byId(onDisk, 'rn').body,
      rec(onDisk.tray[0]).body,
      byId(onDisk, 'bt').text,
      notes.some(c => 'text' in c),
    ],
    [BOARD_FORMAT, 'ZqwordsW', 'Zqplain edited', 'Zq **bold** end\n- Zqpoint Zqmore', 'Zqtraywords', 'Zqbig', false],
    'the board file says its format and holds each note’s words as body, no note a text, and a big title its text',
  );

  // Find matches the words as they are drawn: a rich note's markers are not part of them
  for (const [word, id] of [
    ['zqplain', 'n2'],
    ['zqmore', 'rn'],
    ['zq bold end', 'rn'],
    ['zqwordsw', 'n1'],
  ] as const) {
    const found = await search(word);
    assert.deepStrictEqual([found.count, found.cur], ['1 of 1', [id]], `Find matches “${word}” in ${id}`);
    await leaveFind();
  }
  assert.strictEqual((await search('**bold')).count, 'No matches', 'and not the markers a rich note is written with');
  await leaveFind();

  // a copy and a template of format 5 are upgraded, one of the current format is not
  const cardsNow = async () => (await cardsOnPage()).length;
  const tpl = (v: number, more: Record<string, unknown>) => ({
    id: `t-${v}`,
    name: `Zq${v}`,
    mode: 'add',
    links: [],
    v,
    cards: [card('a', 'note', more), card('b', 'title', { text: 'Zqtplbig' })],
  });
  const usedAs = async (v: number, more: Record<string, unknown>) => {
    const before = await cardsNow();
    await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), tpl(v, more));
    return (await cardsOnPage()).slice(before).map(rec);
  };
  const fromFive = await usedAs(5, { text: 'Zqtplold' });
  assert.deepStrictEqual(
    [fromFive[0]?.body, has(rec(fromFive[0]), 'text'), fromFive[1]?.text],
    ['Zqtplold', [false], 'Zqtplbig'],
    'a format 5 template has its note’s words moved, and its big title’s left',
  );
  const fromNow = await usedAs(BOARD_FORMAT, { body: 'Zqtplnow', text: 'Zqstray' });
  assert.deepStrictEqual(
    [fromNow[0]?.body, fromNow[0]?.text],
    ['Zqtplnow', 'Zqstray'],
    'one of the current format is not touched',
  );

  const keep = (v: number, more: Record<string, unknown>) =>
    page.evaluate(([clip]) => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), [
      { v, from: 'elsewhere', text: 'x', links: [], cards: [card('c', 'note', more)] },
    ] as const);
  const pasted = async (v: number, more: Record<string, unknown>) => {
    await keep(v, more);
    await page.reload();
    await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
    const before = await cardsNow();
    await page.evaluate(() => window.__fenmyr.pasteCards());
    return rec((await cardsOnPage()).slice(before)[0]);
  };
  const copyFive = await pasted(5, { text: 'Zqcopyold' });
  assert.deepStrictEqual(
    [copyFive.body, has(copyFive, 'text')],
    ['Zqcopyold', [false]],
    'a format 5 copy has its note’s words moved when pasted',
  );
  const copyNow = await pasted(BOARD_FORMAT, { body: 'Zqcopynow' });
  assert.deepStrictEqual(
    [copyNow.body, has(copyNow, 'text')],
    ['Zqcopynow', [false]],
    'one of the current format is pasted as it is',
  );
  const copied = await page.evaluate(() => {
    window.__fenmyr.selectOnly(['n2']);
    return window.__fenmyr.copyCards()?.text;
  });
  assert.strictEqual(copied, 'Zqplain edited', 'a copy’s text is the note’s words');

  // a note dropped on a doc brings its words, plain and rich, into its body
  const drag = async (from: string, to: string) => {
    // a paste above glides the view to the card it placed, and a box read mid-glide is not where the app maps the mouse
    await still(page);
    const a = await page.locator(`#cards [data-id="${from}"]`).boundingBox(),
      b = await page.locator(`#cards [data-id="${to}"]`).boundingBox();
    assert.ok(a && b, 'both cards are on the board');
    await page.mouse.move(a.x + a.width / 2, a.y + a.height - 20);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    await still(page);
  };
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await drag('n2', 'd1');
  await drag('rn', 'd1');
  const docBody = String((await stored('d1')).body);
  assert.ok(docBody.includes('Zqplain edited'), 'a plain note dropped on a doc brings its words');
  assert.ok(docBody.includes('Zqpoint Zqmore'), 'and a rich note its words, without their markers');
  assert.ok(!docBody.includes('**'), 'with none of the markup it is written in');
  const pageJson = JSON.stringify((await stored('d1')).doc);
  assert.ok(
    pageJson.includes('Zqplain edited') && pageJson.includes('Zqpoint Zqmore'),
    'and the page of the doc has the words of both',
  );

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
} finally {
  await l.close();
}

// a board saved in format 5, as the build before this one wrote it, draws its notes and saves their words as body
const five = board('b5', {
  v: 5,
  cards: [
    at('n', 'note', 60, 140, 260, 150, { title: 'Zqfive', text: 'Zqfivewords', label: 'Zqfivepill' }),
    at('r', 'note', 360, 140, 260, 150, { text: 'Zq **five**', rich: true }),
    at('bt', 'title', 660, 140, 320, 50, { text: 'Zqfivebig' }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const k = await launch({ boards: [five], open: 'b5' });
try {
  assert.deepStrictEqual(
    await Promise.all(
      ['n', 'bt'].map(id =>
        k.page.evaluate(
          id =>
            document.querySelector(`#cards [data-id="${id}"] ${id === 'bt' ? '.text' : '.note-body'}`)?.textContent ??
            null,
          id,
        ),
      ),
    ),
    ['Zqfivewords', 'Zqfivebig'],
    'a format 5 board draws a note’s words and a big title’s',
  );
  await k.page.locator('#cards [data-id="n"] .note-body').dblclick();
  await k.page.keyboard.press('Control+End');
  await k.page.keyboard.type(' moved');
  await k.page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await k.page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const file = JSON.parse(fs.readFileSync(path.join(k.data, 'fenmyr', 'boards', 'b5.json'), 'utf8'));
  assert.deepStrictEqual(
    [file.v, byId(file, 'n').body, byId(file, 'r').body, byId(file, 'r').rich, byId(file, 'bt').text],
    [BOARD_FORMAT, 'Zqfivewords moved', 'Zq **five**', true, 'Zqfivebig'],
    'and the file it saves says the current format, holds each note’s words as body, and keeps a big title’s text',
  );
  assert.deepStrictEqual(
    [file.cards.map(rec).some((c: Record<string, unknown>) => c.type === 'note' && 'text' in c)],
    [false],
    'with no note left holding text',
  );
  assert.deepStrictEqual(k.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT BODY PAGE OK');
} finally {
  await k.close();
}
