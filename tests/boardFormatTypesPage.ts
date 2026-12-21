// What the app does with card types stored as `checklist`, `collection`, `screen` and `bigTitle` (format 8 to 9): a board of
// format 1 and one of format 8 draw each kind as itself, in its own style and not as the Unknown card, and the board file
// keeps the new ids; the toolbar keeps the ids a saved order calls its tools, and each tool still makes its card; Layers
// shows each kind with its tool's icon; a copy, a template and a zip of an older format are upgraded when pasted, used or
// imported, and the ones the app makes say the new ids. The step on its own is tests/boardFormatTypes.ts, and Myra's side is
// tests/boardFormatTypesMyra.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import type { Template } from '../src/shared/ops.ts';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';
import { launch } from './support/launch.ts';
import { savesQuiet } from './support/saves.ts';
import { rect, still } from './support/settled.ts';
import { check } from './support/wireKit.ts';
import { board, byId, card, dialogsAnswer, manifestFor, rec, zipOf } from './support/zipKit.ts';
import { exportRow, importFromHome, readBoards, saidSaved } from './support/zipUi.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown> = {}) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
// in format 1, as a board written before any of this: no v, the words of a checklist, a big title and a collection as text,
// a screen's name as name, and the old ids
const onPage = board('b1', {
  name: 'Typed',
  cards: [
    at('td', 'todo', 60, 200, 240, 180, {
      text: 'Zqlist',
      items: [
        { t: 'Zqone', done: false },
        { t: 'Zqtwo', done: true },
      ],
      color: 'butter',
    }),
    at('bt', 'title', 60, 60, 320, 50, { text: 'Zqbig' }),
    at('co', 'coll', 360, 200, 288, 200, { text: 'Zqcoll', kids: [], color: 'pink' }),
    at('fr', 'frame', 720, 100, 240, 420, { name: 'Zqscreen', device: 'Custom' }),
    at('n', 'note', 360, 460, 220, 140, { name: 'Zqnote', text: 'Zqwords' }),
  ],
  tray: [at('tt', 'todo', 0, 0, 240, 180, { text: 'Zqtray', items: [] })],
  view: { x: 0, y: 0, z: 1 },
});
// in format 8, as the last build wrote it: the new part names and the old ids
const eight = board('b8', {
  v: 8,
  name: 'Eight',
  cards: [
    at('td', 'todo', 60, 200, 240, 180, {
      title: 'Zqeightlist',
      items: [{ t: 'Zqitem', done: false }],
      color: 'butter',
    }),
    at('bt', 'title', 60, 60, 320, 50, { text: 'Zqeightbig' }),
    at('co', 'coll', 360, 200, 288, 200, { name: 'Zqeightcoll', kids: [], color: 'pink' }),
    at('fr', 'frame', 720, 100, 240, 420, { name: 'Zqeightscreen', device: 'Custom' }),
  ],
  tray: [],
  view: { x: 0, y: 0, z: 1 },
});
// a person's saved toolbar order calls the tools by the ids they have always had, the four of them first
const FOUR = ['frame', 'coll', 'title', 'todo'];
const order = [...FOUR, ...TOOLBAR.tools.map(t => t.id).filter(id => !FOUR.includes(id))];
const l = await launch({ boards: [onPage, eight], open: 'b1', settings: { toolbar: { order, hidden: [] } } });
const { page, app } = l;

// the type of each card in a list a file or a zip holds
const typesIn = (cards: unknown) => (Array.isArray(cards) ? cards.map(c => rec(c).type) : []);
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const cardsNow = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard().cards)));
const typesNow = async () => Object.fromEntries((await cardsNow()).map(c => [c.id, c.type]));
const open = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
  await still(page);
};
const flush = () => page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
const reload = async () => {
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await still(page);
};
// how a card is drawn: which kind of card its class says, and the words and style that only its own kind has
const look = (id: string) =>
  page.evaluate(id => {
    const el = document.querySelector(`#cards [data-id="${id}"]`),
      css = (selector: string) => {
        const e = el?.querySelector(selector);
        return e ? getComputedStyle(e) : null;
      },
      text = (selector: string) => el?.querySelector(selector)?.textContent ?? null;
    return {
      kind: ['checklist', 'bigTitle', 'collection', 'screen', 'note', 'unknown'].find(k => el?.classList.contains(k)),
      head: text('.checklist-title'),
      items: [...(el?.querySelectorAll('li span') ?? [])].map(e => e.textContent),
      listStyle: css('ul')?.listStyleType ?? null,
      big: text('.text'),
      bigSize: css('.text')?.fontSize ?? null,
      paper: css(':scope > .card-paper')?.display ?? null,
      header: text('.collection-header .text'),
      screenName: text('.screen-name'),
      screenNamePlaced: css('.screen-name')?.position ?? null,
    };
  }, id);
const tray = () => page.evaluate(() => window.__fenmyr.curBoard().tray.map(c => c.type));

try {
  await check('a format 1 board draws each kind as itself, in its own style', async () => {
    assert.deepStrictEqual(
      await typesNow(),
      { td: 'checklist', bt: 'bigTitle', co: 'collection', fr: 'screen', n: 'note' },
      'the cards are held under their new ids, and none is the Unknown card',
    );
    assert.deepStrictEqual(await tray(), ['checklist'], 'and the one in Unsorted');
    const td = await look('td');
    assert.deepStrictEqual(
      [td.kind, td.head, td.items, td.listStyle],
      ['checklist', 'Zqlist', ['Zqone', 'Zqtwo'], 'none'],
      'a checklist is drawn with its heading and items, and no bullets of its own',
    );
    const bt = await look('bt');
    assert.deepStrictEqual(
      [bt.kind, bt.big, bt.bigSize, bt.paper],
      ['bigTitle', 'Zqbig', '44px', 'none'],
      'a big title is drawn in big letters with no paper behind it',
    );
    const co = await look('co');
    assert.deepStrictEqual(
      [co.kind, co.header, co.paper],
      ['collection', 'Zqcoll', 'none'],
      'a collection is drawn with its header and no paper behind it',
    );
    const fr = await look('fr');
    assert.deepStrictEqual(
      [fr.kind, fr.screenName, fr.screenNamePlaced],
      ['screen', 'Zqscreen', 'absolute'],
      'a screen is drawn with its name above it',
    );
    assert.deepStrictEqual((await look('n')).kind, 'note', 'and a note is a note');
  });

  await check('the board file keeps the new ids, and opens again drawing them', async () => {
    await savesQuiet(page);
    await flush();
    const disk = readBoards(l.data).find(b => b.id === 'b1');
    assert.ok(disk, 'the board is saved');
    const raw = JSON.stringify(disk);
    assert.deepStrictEqual(
      [disk.v, typesIn(disk.cards), typesIn(disk.tray)],
      [BOARD_FORMAT, ['checklist', 'bigTitle', 'collection', 'screen', 'note'], ['checklist']],
      'the file says its format and holds each card under its new id, on the board and in Unsorted',
    );
    assert.ok(!/"type":"(todo|coll|frame|title)"/.test(raw), 'and no card says an old id');
    await reload();
    assert.deepStrictEqual(
      [(await look('td')).head, (await look('co')).header, (await look('fr')).screenName, (await look('bt')).big],
      ['Zqlist', 'Zqcoll', 'Zqscreen', 'Zqbig'],
      'it opens again drawing them',
    );
  });

  await check('a format 8 board draws each kind as itself too', async () => {
    await open('b8');
    assert.deepStrictEqual(
      await typesNow(),
      { td: 'checklist', bt: 'bigTitle', co: 'collection', fr: 'screen' },
      'its cards are held under their new ids',
    );
    assert.deepStrictEqual(
      [(await look('td')).head, (await look('bt')).big, (await look('co')).header, (await look('fr')).screenName],
      ['Zqeightlist', 'Zqeightbig', 'Zqeightcoll', 'Zqeightscreen'],
      'and drawn with their words',
    );
    await flush();
    const disk = readBoards(l.data).find(b => b.id === 'b8');
    assert.deepStrictEqual(
      [disk?.v, typesIn(disk?.cards)],
      [BOARD_FORMAT, ['checklist', 'bigTitle', 'collection', 'screen']],
      'and the file it saves says the current format and the new ids',
    );
  });

  await check('the toolbar keeps the ids a saved order calls its tools, and each makes its card', async () => {
    await open('b1');
    const ids = await page.evaluate(() =>
      [...document.querySelectorAll('#tools > [data-add]')].map(b => b instanceof HTMLElement && b.dataset.add),
    );
    assert.deepStrictEqual(
      ids.slice(0, 4),
      FOUR,
      'a saved order of the old tool ids still sets the order of the tools',
    );
    // the Collection tool opens a picker of a collection or a section, and `pick` is the one chosen there
    const placed = async (tool: string, pick?: string) => {
      const had = new Set((await cardsNow()).map(c => c.id));
      await page.click(`#tools [data-add="${tool}"]`);
      if (pick) await page.click(`#collPick [data-place="${pick}"]`);
      const stage = await rect(page, '#stage');
      await page.mouse.click(stage.x + stage.width * 0.55, stage.y + stage.height * 0.6);
      await still(page);
      await page.keyboard.press('Escape');
      await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
      return (await cardsNow()).filter(c => !had.has(c.id)).map(c => c.type);
    };
    assert.deepStrictEqual(await placed('todo'), ['checklist'], 'the checklist tool makes a checklist');
    assert.deepStrictEqual(await placed('title'), ['bigTitle'], 'the big title tool makes a big title');
    assert.deepStrictEqual(await placed('coll', 'coll'), ['collection'], 'the collection tool makes a collection');
    assert.deepStrictEqual(await placed('frame'), ['screen'], 'and the wireframe tool makes a screen');
  });

  await check('Layers shows each kind with the icon of its tool', async () => {
    const icons = await page.evaluate(() => {
      const strip = (svg: Element | null | undefined) => {
        const k = svg?.cloneNode(true);
        if (!(k instanceof Element)) return null;
        k.removeAttribute('width');
        k.removeAttribute('height');
        return k.outerHTML;
      };
      const tool = (id: string) => strip(document.querySelector(`#tools [data-add="${id}"] svg`)),
        layer = (id: string) => strip(document.querySelector(`#layers .ly[data-key="${id}"] .ly-ic svg`));
      return ['td', 'bt', 'co', 'fr'].map((id, i) => [layer(id), tool(['todo', 'title', 'coll', 'frame'][i] ?? '')]);
    });
    for (const [layer, tool] of icons)
      assert.ok(layer && layer === tool, 'its layer has the icon of the tool that makes it');
  });

  await check(
    'a copy of format 8 is upgraded when pasted, and one of the current format is read as it is',
    async () => {
      const pasted = async (clip: Record<string, unknown>) => {
        await page.evaluate(clip => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), clip);
        await reload();
        const had = new Set((await cardsNow()).map(c => c.id));
        await page.evaluate(() => window.__fenmyr.pasteCards());
        await still(page);
        return (await cardsNow()).filter(c => !had.has(c.id)).map(c => c.type);
      };
      const kinds = (...types: string[]) =>
        types.map((type, i) =>
          at(`k${i}`, type, 40 * i, 0, 100, 80, type === 'coll' || type === 'collection' ? { kids: [] } : {}),
        );
      assert.deepStrictEqual(
        await pasted({ v: 8, from: 'elsewhere', text: 'x', cards: kinds('todo', 'coll', 'frame', 'title') }),
        ['checklist', 'collection', 'screen', 'bigTitle'],
        'a copy of format 8 is pasted as the new kinds',
      );
      assert.deepStrictEqual(
        await pasted({ v: BOARD_FORMAT, from: 'elsewhere', text: 'x', cards: kinds('checklist', 'collection') }),
        ['checklist', 'collection'],
        'one of the current format is pasted as it is',
      );
      await page.evaluate(() => window.__fenmyr.selectOnly(['td']));
      const clip = await page.evaluate(() => {
        window.__fenmyr.copyCards();
        return JSON.parse(localStorage.getItem('fenmyr:clip') ?? 'null');
      });
      assert.deepStrictEqual(
        [clip.v, clip.cards.map((c: Record<string, unknown>) => c.type)],
        [BOARD_FORMAT, ['checklist']],
        'a copy the app makes says the current format and the new id',
      );
    },
  );

  await check(
    'a template of an older format is upgraded when used, and one the app saves says the new ids',
    async () => {
      const tpl = (v: number | undefined, kinds: string[]) => ({
        id: `t-${v}`,
        name: `Zq${v}`,
        mode: 'add',
        ...(v === undefined ? {} : { v }),
        cards: kinds.map((type, i) => at(`t${i}`, type, 40 * i, 0, 100, 80, type === 'coll' ? { kids: [] } : {})),
      });
      const used = async (t: Template) => {
        const had = new Set((await cardsNow()).map(c => c.id));
        await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add').then(() => {}), t);
        await still(page);
        return (await cardsNow()).filter(c => !had.has(c.id)).map(c => c.type);
      };
      // A screen saved as a template keeps the cards on it. On b1 the checks before this placed and pasted cards where
      // the view was, some of them onto its screen, so the template is saved from b8, which holds only the four kinds,
      // and before the older templates below put cards on it.
      await open('b8');
      const made = await page.evaluate(() =>
        window.__fenmyr.saveAsTemplate('Zq types', ['td', 'co', 'fr', 'bt'], { desc: '', mode: 'add' }),
      );
      assert.ok(made, 'a template is saved from the four kinds');
      assert.deepStrictEqual(
        [made.v, made.cards.map(c => rec(c).type).sort()],
        [BOARD_FORMAT, ['bigTitle', 'checklist', 'collection', 'screen']],
        'it says the current format and holds the new ids',
      );
      assert.deepStrictEqual(
        await used(tpl(undefined, ['todo', 'coll', 'frame', 'title'])),
        ['checklist', 'collection', 'screen', 'bigTitle'],
        'a template of format 1 is used as the new kinds',
      );
      assert.deepStrictEqual(
        await used(tpl(8, ['todo', 'coll', 'frame', 'title'])),
        ['checklist', 'collection', 'screen', 'bigTitle'],
        'and one of format 8',
      );
      const file = rec(JSON.parse(fs.readFileSync(path.join(dir('templates'), `${made.id}.json`), 'utf8')));
      assert.deepStrictEqual(
        [file.v, typesIn(file.cards).sort()],
        [BOARD_FORMAT, ['bigTitle', 'checklist', 'collection', 'screen']],
        'and so does the file in the templates folder',
      );
      assert.deepStrictEqual(
        await used(made),
        made.cards.map(c => rec(c).type),
        'which is used as it is',
      );
    },
  );

  await check(
    'a zip made before this step is imported with the new ids, and the zip the app makes holds them',
    async () => {
      const zipPath = path.join(l.data, 'Old.fenmyr.zip');
      const oldBoard = board('z1', { name: 'Zq old', cards: onPage.cards, tray: onPage.tray });
      fs.writeFileSync(zipPath, zipOf(manifestFor(['z1']), { z1: oldBoard }));
      await importFromHome(app, page, zipPath, 'Zq old');
      const came = readBoards(l.data).find(b => b.name === 'Zq old');
      assert.ok(came, 'the zip came in as a board of its own');
      assert.deepStrictEqual(
        [came.v, typesIn(came.cards), typesIn(came.tray)],
        [BOARD_FORMAT, ['checklist', 'bigTitle', 'collection', 'screen', 'note'], ['checklist']],
        'a format 1 board in it is saved with the new ids',
      );
      await flush();
      const out = path.join(l.data, 'Typed.fenmyr.zip');
      await dialogsAnswer(app, out, null);
      await open('b1');
      const dialog = await exportRow(page, 'Typed');
      await dialog.ok();
      await saidSaved(page, 'Typed');
      await importFromHome(app, page, out, 'Typed 2');
      const copy = readBoards(l.data).find(b => b.id !== 'b1' && b.name === 'Typed 2');
      assert.ok(copy, 'the zip the app made came in as a board');
      const copied = typesIn(copy.cards);
      assert.deepStrictEqual(
        copied.slice(0, 5),
        ['checklist', 'bigTitle', 'collection', 'screen', 'note'],
        'the board that came back holds the new ids',
      );
      assert.ok(
        copied.every(type => ['checklist', 'bigTitle', 'collection', 'screen', 'note'].includes(String(type))),
        'and so do the cards the checks above added to it: no old id, and no card it cannot read',
      );
      assert.deepStrictEqual(
        [(await look('td')).kind, (await look('fr')).kind, byId(rec(copy), 'td').title],
        ['checklist', 'screen', 'Zqlist'],
        'and opens drawing them',
      );
    },
  );

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT TYPES PAGE OK');
} finally {
  await l.close();
}
