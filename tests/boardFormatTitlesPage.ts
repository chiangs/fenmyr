// What the app does with the title of a note, a checklist, a doc and a canvas stored as `title` (format 2 to 3): a format 1
// board shows them and Layers names the cards by them; each is edited in place, and a doc's in its own page; Find matches
// them; a canvas's change reaches the board inside it, and the board's name reaches the canvas; cards dropped into a doc
// bring their titles; a doc downloads as Word and as PDF under its title; and a template and a copy of format 2 are
// upgraded when used or pasted. Myra's side is tests/boardFormatTitlesMyra.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, byId, card, itemsSay, rec, typeAt } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
const kid = (id: string, name: string) => ({
  ...board(id, { parent: 'b1' }),
  name,
  color: 'sky',
  view: { x: 0, y: 0, z: 1 },
});
const onPage = board('b1', {
  cards: [
    at('n1', 'note', 60, 140, 220, 140, { name: 'Zqnotetitle', text: 'Zqnotebody', color: 'butter' }),
    at('t1', 'todo', 340, 140, 240, 180, { text: 'Zqlisttitle', items: [{ t: 'Zqitem' }] }),
    at('d1', 'doc', 640, 140, 240, 52, { text: 'Zqdoctitle', body: 'Zqdocbody' }),
    at('c1', 'canvas', 940, 140, 260, 180, { text: 'Zqcanvastitle', board: 'child' }),
    at('c2', 'canvas', 940, 380, 260, 180, { text: 'Zqstale', board: 'child2' }),
    at('n2', 'note', 60, 380, 220, 140, { name: 'Zqdropnote', text: 'Zqdropwords' }),
    at('t2', 'todo', 340, 380, 240, 180, { text: 'Zqdroplist', items: [{ t: 'Zqdropitem' }] }),
  ],
  tray: [at('tn', 'note', 0, 0, 220, 140, { name: 'Zqtraytitle', text: 'Zqtraybody' })],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({
  boards: [onPage, kid('child', 'Zqcanvastitle'), kid('child2', 'Zqrenamedchild')],
  open: 'b1',
  claude: true,
});
const { page } = l;
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const stored = async (id: string) => (await cardsOnPage()).find(c => c.id === id) ?? {};
const shown = (selector: string) => page.locator(selector).first().textContent();
const blur = () =>
  page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
// double-click the words, replace them, and leave the field
async function retype(selector: string, words: string) {
  await page.dblclick(selector);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(words);
  await blur();
  await still(page);
}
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
const has = (c: Record<string, unknown>, ...keys: string[]) => keys.map(k => k in c);
try {
  // a format 1 board shows its titles, and holds them as title
  assert.deepStrictEqual(
    await Promise.all([
      shown('#cards [data-id="n1"] .note-title'),
      shown('#cards [data-id="t1"] .checklist-title'),
      shown('#cards [data-id="d1"] .pill .text'),
      shown('#cards [data-id="c1"] .cv-head .text'),
    ]),
    ['Zqnotetitle', 'Zqlisttitle', 'Zqdoctitle', 'Zqcanvastitle'],
    'a note, a checklist, a doc and a canvas on a format 1 board show their titles',
  );
  assert.deepStrictEqual(
    [await stored('n1'), await stored('t1'), await stored('d1'), await stored('c1')].map(c => c.title),
    ['Zqnotetitle', 'Zqlisttitle', 'Zqdoctitle', 'Zqcanvastitle'],
    'and hold them as title',
  );
  assert.deepStrictEqual(
    [has(await stored('n1'), 'name'), has(await stored('t1'), 'text'), has(await stored('d1'), 'text')],
    [[false], [false], [false]],
    'with no name on the note and no text on the checklist or the doc',
  );
  assert.deepStrictEqual(
    [(await stored('n1')).body, (await stored('d1')).body],
    ['Zqnotebody', 'Zqdocbody'],
    'and the note keeps its words in body, as the doc does',
  );
  const inTray = await page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.tray[0] ?? null)));
  assert.deepStrictEqual([inTray?.title, 'name' in inTray], ['Zqtraytitle', false], 'a note in the tray too');
  assert.strictEqual(
    (await stored('c2')).title,
    'Zqrenamedchild',
    'a canvas takes the name of the board inside it, as its title',
  );
  assert.strictEqual('text' in (await stored('c2')), false, 'and has no text');

  const names = await layerNames();
  assert.deepStrictEqual(
    ['Zqnotetitle', 'Zqlisttitle', 'Zqdoctitle', 'Zqcanvastitle'].map(n => names.includes(n)),
    [true, true, true, true],
    'Layers names the note, the checklist, the doc and the canvas by their titles',
  );

  // each is edited in place, and only the title changes
  await retype('#cards [data-id="n1"] .note-title', 'Zqnote edited');
  const note = await stored('n1');
  assert.deepStrictEqual(
    [note.title, note.body, has(note, 'name')],
    ['Zqnote edited', 'Zqnotebody', [false]],
    'a note’s title is edited in place into title, and its words are left',
  );
  await retype('#cards [data-id="t1"] .checklist-title', 'Zqlist edited');
  const list = await stored('t1');
  assert.deepStrictEqual(
    [list.title, has(list, 'text'), itemsSay(list.items)],
    ['Zqlist edited', [false], [{ t: 'Zqitem' }]],
    'a checklist’s heading is edited into title, and no text is written',
  );
  await retype('#cards [data-id="d1"] .pill .text', 'Zqdoc edited');
  const doc = await stored('d1');
  assert.deepStrictEqual(
    [doc.title, has(doc, 'text'), doc.body],
    ['Zqdoc edited', [false], 'Zqdocbody'],
    'a doc’s title is edited into title, and its body is left',
  );
  await page.evaluate(() => {
    const was = window.Fenmyr.save;
    Reflect.set(window, 'savedNames', []);
    window.Fenmyr.save = async b => {
      const saved = await was(b);
      const seen = Reflect.get(window, 'savedNames');
      if (Array.isArray(seen)) seen.push(b.name);
      return saved;
    };
  });
  await retype('#cards [data-id="c1"] .cv-head .text', 'Zqcanvas edited');
  const canvas = await stored('c1');
  assert.deepStrictEqual(
    [canvas.title, has(canvas, 'text')],
    ['Zqcanvas edited', [false]],
    'a canvas’s title is edited into title',
  );
  await page.waitForFunction(() => {
    const seen = Reflect.get(window, 'savedNames');
    return Array.isArray(seen) && seen.includes('Zqcanvas edited');
  });
  assert.strictEqual(
    JSON.parse(fs.readFileSync(path.join(dir('boards'), 'child.json'), 'utf8')).name,
    'Zqcanvas edited',
    'and the board inside it is renamed to match',
  );

  // a doc's own page has its title in the field at the top, and typing there changes title
  await page.locator('#cards [data-id="d1"] .pill svg').first().dblclick();
  await page.waitForSelector('.dv-prose');
  assert.strictEqual(await page.inputValue('#dvTitle'), 'Zqdoc edited', 'the doc’s page shows its title');
  await page.fill('#dvTitle', 'Zqdoc retitled');
  assert.deepStrictEqual(
    [(await stored('d1')).title, has(await stored('d1'), 'text')],
    ['Zqdoc retitled', [false]],
    'a title typed on the page goes into title',
  );
  assert.ok(
    (await page.textContent('#dvWhere'))?.endsWith('Zqdoc retitled'),
    'and the line above the page names the doc by it',
  );

  // it downloads as Word and as PDF under that title
  await page.evaluate(() => {
    Reflect.set(window, 'got', {});
    window.Fenmyr.saveFile = async (data, name) => {
      Object.assign(Reflect.get(window, 'got'), { word: { data, name } });
      return name;
    };
    window.Fenmyr.docPDF = async (html, name) => {
      Object.assign(Reflect.get(window, 'got'), { pdf: { html, name } });
      return name;
    };
  });
  await page.click('#dvExport');
  await page.click('[data-word]');
  await page.waitForFunction(() => 'word' in Reflect.get(window, 'got'));
  await page.click('#dvExport');
  await page.click('[data-pdf]');
  await page.waitForFunction(() => 'pdf' in Reflect.get(window, 'got'));
  const got = await page.evaluate(() => JSON.parse(JSON.stringify(Reflect.get(window, 'got'))));
  assert.strictEqual(got.word.name, 'Zqdoc retitled', 'the Word file is named by the title');
  const parts = unzipSync(Uint8Array.from(atob(got.word.data), c => c.charCodeAt(0)));
  const docx = Object.values(parts)
    .map(p => strFromU8(p))
    .join('\n');
  assert.ok(docx.includes('Zqdoc retitled'), 'and it holds the title');
  assert.strictEqual(got.pdf.name, 'Zqdoc retitled', 'the PDF is named by the title');
  assert.ok(got.pdf.html.includes('<h1 class="doc-title">Zqdoc retitled</h1>'), 'and opens with it');
  await page.click('#dvClose');
  await still(page);

  // cards dragged onto the doc bring their titles, in its body
  const drag = async (from: string, to: string) => {
    // a box read while the view still glides is not where the app maps the mouse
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
  await drag('n2', 'd1');
  await drag('t2', 'd1');
  const body = String((await stored('d1')).body);
  assert.ok(
    body.includes('Zqdropnote') && body.includes('Zqdropwords'),
    'a note dropped on a doc brings its title and words',
  );
  assert.ok(body.includes('Zqdroplist') && body.includes('Zqdropitem'), 'a checklist brings its heading and items');
  assert.ok(body.startsWith('Zqdocbody'), 'after the text the doc had');
  // and the doc's page gets them as bold lines above the words
  const pageJson = JSON.stringify((await stored('d1')).doc);
  assert.ok(
    pageJson.includes('Zqdropnote') && pageJson.includes('Zqdroplist'),
    'the page of the doc has the title of the note and the heading of the checklist',
  );

  // what the board holds when saved
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir('boards'), 'b1.json'), 'utf8'));
  assert.deepStrictEqual(
    [onDisk.v, byId(onDisk, 'n1').title, byId(onDisk, 'd1').title, byId(onDisk, 'c1').title],
    [BOARD_FORMAT, 'Zqnote edited', 'Zqdoc retitled', 'Zqcanvas edited'],
    'the board file says its format and holds each title as title',
  );
  // a template and a copy of format 2 are upgraded, one of the current format is not
  const tpl = (title: string, v: number, more: Record<string, unknown>) => ({
    id: `t-${title}`,
    name: title,
    mode: 'add',
    links: [],
    v,
    cards: [card('a', 'note', { text: 'words', ...more })],
  });
  const usedAs = async (v: number, more: Record<string, unknown>) => {
    const before = (await cardsOnPage()).length;
    await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), tpl(`Zq${v}`, v, more));
    const added = (await cardsOnPage()).slice(before);
    return added.map(rec)[0] ?? {};
  };
  const fromTwo = await usedAs(2, { name: 'Zqtplold' });
  assert.deepStrictEqual(
    [fromTwo.title, has(fromTwo, 'name')],
    ['Zqtplold', [false]],
    'a format 2 template is upgraded',
  );
  const fromNow = await usedAs(BOARD_FORMAT, { name: 'Zqtplnow' });
  assert.deepStrictEqual(
    [fromNow.name, has(fromNow, 'title')],
    ['Zqtplnow', [false]],
    'one of the current format is not',
  );

  const keep = (v: number, more: Record<string, unknown>) =>
    page.evaluate(([clip]) => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), [
      { v, from: 'elsewhere', text: 'x', links: [], cards: [card('c', typeAt(v, 'todo'), more)] },
    ] as const);
  const pasted = async (v: number, more: Record<string, unknown>) => {
    await keep(v, more);
    await page.reload();
    await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
    const before = (await cardsOnPage()).length;
    await page.evaluate(() => window.__fenmyr.pasteCards());
    return rec((await cardsOnPage()).slice(before)[0]);
  };
  const copyTwo = await pasted(2, { text: 'Zqcopyold' });
  assert.deepStrictEqual(
    [copyTwo.title, has(copyTwo, 'text')],
    ['Zqcopyold', [false]],
    'a format 2 copy is upgraded when pasted',
  );
  const copyNow = await pasted(BOARD_FORMAT, { text: 'Zqcopynow' });
  assert.deepStrictEqual(
    [copyNow.text, has(copyNow, 'title')],
    ['Zqcopynow', [false]],
    'one of the current format is not',
  );

  // Find matches each title, as it is now
  for (const [word, id] of [
    ['zqnote edited', 'n1'],
    ['zqlist edited', 't1'],
    ['zqdoc retitled', 'd1'],
    ['zqcanvas edited', 'c1'],
  ] as const) {
    const found = await search(word);
    assert.deepStrictEqual([found.count, found.cur], ['1 of 1', [id]], `Find matches the title of ${id}`);
    await leaveFind();
  }

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT TITLES PAGE OK');
} finally {
  await l.close();
}
