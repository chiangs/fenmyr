// What the app does with wires stored as `wires` and the ones in Unsorted as `trayWires` (format 7 to 8): a board of format 1
// draws its wires with their arrowheads, their words and their dashes, and holds them as wires; one is drawn, deleted and
// undone; a pair of cards goes into Unsorted with its wire and comes back out with it; the wires are copied and pasted with
// their cards, kept in a template and used from one; the board file keeps them, and so does a zip; a copy and a template
// of format 7 are upgraded when pasted or used. The step on its own is tests/boardFormatWires.ts, the starter boards and
// frameworks are tests/boardFormatWiresBuiltIn.ts, and Myra's side is tests/boardFormatWiresMyra.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';
import { BOTH, BOTH_STYLE, check, style, wireKit, wiresBoard, wiresIn } from './support/wireKit.ts';
import { dialogsAnswer, rec } from './support/zipKit.ts';
import { exportRow, importFromHome, readBoards, saidSaved } from './support/zipUi.ts';

const note = (id: string, x: number, words: string) => ({
  id,
  type: 'note',
  x,
  y: 0,
  w: 200,
  h: 100,
  r: 0,
  color: 'butter',
  text: words,
  tie: 'tn',
});
const TRAYED = { id: 'tw', a: 'tn', b: 'tm', arrow: true, label: 'Zqtraywire' };
// in format 1, as a board written before any of this: no v, and the wires in links and trayLinks. Two cards wait in
// Unsorted joined by a wire, as cards that went in together do
const onPage = {
  ...wiresBoard,
  id: 'wf',
  name: 'Wired',
  tray: [note('tn', 0, 'Zqtray'), note('tm', 300, 'Zqmate')],
  trayLinks: [TRAYED],
};
const l = await launch({ boards: [onPage], open: 'wf' });
const { page, app } = l;
const { board, wiresNow, wireNow, ids, open, select, heads } = wireKit(page);

const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const held = async () => {
  const b = await board();
  return { wires: b.wires.map(w => w.id), trayWires: (b.trayWires ?? []).map(w => w.id), keys: Object.keys(b) };
};
const look = (id: string) =>
  page.evaluate(id => {
    const hit = document.querySelector(`.wires path.w-hit[data-wire="${id}"]`),
      arrow = hit?.previousElementSibling?.classList.contains('w-arrow') ? hit.previousElementSibling : null,
      line = arrow ? arrow.previousElementSibling : (hit?.previousElementSibling ?? null);
    return {
      drawn: !!hit,
      dash: !!line?.classList.contains('dash'),
      label: document.querySelector(`.wire-label[data-wire="${id}"]`)?.textContent ?? null,
    };
  }, id);
const flush = () => page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
const reload = async () => {
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await still(page);
};
const centre = async (selector: string) => {
  const r = await rect(page, selector);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await still(page);
};
// a change is its own undo step once the board has saved, which the page does a little after the last change
const saved = () =>
  page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, { polling: 50 });
const cardsOnPage = () => page.evaluate(() => window.__fenmyr.curBoard().cards.length);

try {
  await check('a format 1 board draws its wires, and holds them as wires', async () => {
    const now = await held();
    assert.deepStrictEqual(
      [now.wires.sort(), now.trayWires, now.keys.filter(k => /link/i.test(k))],
      [['wb', 'we', 'wf', 'wn', 'wx'], ['tw'], []],
      'its wires and the one in Unsorted are held as wires and trayWires, and no key of the board says links',
    );
    assert.deepStrictEqual(
      [await look('wb'), await heads('wb')],
      [{ drawn: true, dash: true, label: 'talks to' }, ['start', 'end']],
      'a wire with an arrowhead at each end, words and dashes is drawn with all three',
    );
    assert.deepStrictEqual(
      [await look('wn'), await heads('wn'), await heads('we')],
      [{ drawn: true, dash: false, label: null }, [], ['end']],
      'a plain wire is drawn with none, and one that points one way has its head at the end',
    );
    assert.deepStrictEqual(
      await page.evaluate(() => document.querySelector('#trayList .tray-item[data-id="tn"]')?.textContent ?? null),
      'Zqtray',
      'Unsorted shows its cards',
    );
  });

  await check('a wire is drawn from a card’s knob, deleted and undone', async () => {
    const had = await ids();
    await drag(await centre('#cards [data-id="B"] .knob'), await centre('#cards [data-id="C"]'));
    const made = [...(await ids())].filter(id => !had.has(id));
    assert.strictEqual(made.length, 1, 'dragging from a card’s knob onto another draws one wire');
    await saved();
    const drawnWire = await wireNow(made[0] ?? '');
    assert.deepStrictEqual([drawnWire?.a, drawnWire?.b], ['B', 'C'], 'between the two cards');
    assert.deepStrictEqual([(await look(made[0] ?? '')).drawn, 'links' in (await board())], [true, false], 'and drawn');
    await select(made[0] ?? '');
    await page.keyboard.press('Delete');
    await still(page);
    await saved();
    assert.strictEqual(await wireNow(made[0] ?? ''), undefined, 'Delete takes it away');
    await page.keyboard.press('Control+z');
    await still(page);
    assert.deepStrictEqual(
      [(await wireNow(made[0] ?? ''))?.b, (await look(made[0] ?? '')).drawn],
      ['C', true],
      'and undo brings it back, drawn',
    );
    await page.keyboard.press('Control+z');
    await still(page);
    assert.strictEqual(await wireNow(made[0] ?? ''), undefined, 'and a second undo takes the drawing of it back');
    await page.keyboard.press('Control+Shift+z');
    await still(page);
    assert.strictEqual((await wireNow(made[0] ?? ''))?.a, 'B', 'and redo draws it again');
    assert.strictEqual('links' in (await board()), false, 'with nothing written as links');
  });

  await check('a pair in Unsorted comes out with its wire, and goes back in with it', async () => {
    assert.deepStrictEqual(
      [(await held()).trayWires, (await held()).wires.includes('tw')],
      [['tw'], false],
      'the wire waits in Unsorted as a trayWire, not on the board',
    );
    const stage = await rect(page, '#stage');
    await drag(await centre('#trayList .tray-item[data-id="tn"]'), {
      x: stage.x + 200,
      y: stage.y + stage.height - 90,
    });
    const out = await held();
    assert.deepStrictEqual(
      [out.wires.includes('tw'), out.trayWires, out.keys.includes('trayLinks')],
      [true, [], false],
      'pulling one card out brings its partner and the wire onto the board, and leaves no wire in Unsorted',
    );
    assert.deepStrictEqual(
      [await look('tw'), await heads('tw')],
      [{ drawn: true, dash: false, label: 'Zqtraywire' }, ['end']],
      'drawn, with its words and head',
    );
    await page.evaluate(() => window.__fenmyr.selectOnly(['tn', 'tm']));
    await drag(await centre('#cards [data-id="tn"]'), await centre('#tray'));
    const back = await held();
    assert.deepStrictEqual(
      [back.wires.includes('tw'), back.trayWires, back.keys.includes('trayLinks')],
      [false, ['tw'], false],
      'sending the pair to Unsorted moves the wire to trayWires, and writes no trayLinks',
    );
    assert.strictEqual((await board()).trayWires?.[0]?.label, 'Zqtraywire', 'with its words');
  });

  await check('copy and paste take the wires between the cards, and what is stored says wires', async () => {
    await page.evaluate(() => window.__fenmyr.selectOnly(['A', 'B']));
    const had = await ids();
    const clip = await page.evaluate(() => {
      window.__fenmyr.copyCards();
      return JSON.parse(localStorage.getItem('fenmyr:clip') ?? 'null');
    });
    assert.deepStrictEqual(
      [clip.v, wiresIn(clip.wires).map(w => w.id), 'links' in clip],
      [BOARD_FORMAT, ['wb'], false],
      'a copy is kept as the current format, with the wire between its cards as wires',
    );
    await page.evaluate(() => window.__fenmyr.pasteCards());
    await still(page);
    const made = (await wiresNow()).filter(w => !had.has(w.id));
    assert.strictEqual(made.length, 1, 'pasting makes one wire, between the copies');
    assert.deepStrictEqual(style(made[0]), BOTH_STYLE, 'with every part of it, arrowheads, words and dashes');
    assert.deepStrictEqual((await look(made[0]?.id ?? '')).label, 'talks to', 'drawn with its words');
  });

  await check('a copy of format 7 is upgraded when pasted, and one of the current format is not', async () => {
    const keep = (clip: Record<string, unknown>) =>
      page.evaluate(clip => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), clip);
    const pasted = async (clip: Record<string, unknown>) => {
      await keep(clip);
      await reload();
      const had = await ids();
      await page.evaluate(() => window.__fenmyr.pasteCards());
      await still(page);
      return (await wiresNow()).filter(w => !had.has(w.id));
    };
    const cards = [
      { id: 'ca', type: 'note', x: 0, y: 0, w: 200, h: 100, body: 'Zqa' },
      { id: 'cb', type: 'note', x: 300, y: 0, w: 200, h: 100, body: 'Zqb' },
    ];
    const wire = { id: 'cw', a: 'ca', b: 'cb', arrow: 'both', label: 'Zqcopied' };
    const seven = await pasted({ v: 7, from: 'elsewhere', text: 'x', links: [wire], cards });
    assert.deepStrictEqual(
      seven.map(w => [w.label, w.arrow]),
      [['Zqcopied', 'both']],
      'a copy of format 7 has its links read as wires, and pasted between its cards',
    );
    const now = await pasted({ v: BOARD_FORMAT, from: 'elsewhere', text: 'x', wires: [wire], cards });
    assert.deepStrictEqual(
      now.map(w => w.label),
      ['Zqcopied'],
      'one of the current format is pasted as it is',
    );
    const stray = await pasted({ v: BOARD_FORMAT, from: 'elsewhere', text: 'x', links: [wire], cards });
    assert.deepStrictEqual(stray, [], 'and a stray links on it is not read as a wire');
  });

  await check('a template keeps the wires as wires, and one of format 7 is upgraded when used', async () => {
    await open('wf');
    const made = await page.evaluate(() =>
      window.__fenmyr.saveAsTemplate('Zq wires', ['A', 'B'], { desc: '', mode: 'add' }),
    );
    assert.ok(made, 'the template is saved');
    assert.deepStrictEqual(
      [made.v, wiresIn(made.wires).map(w => w.id), 'links' in made],
      [BOARD_FORMAT, ['wb'], false],
      'it holds the wire between its cards as wires, in the current format',
    );
    const file = rec(JSON.parse(fs.readFileSync(path.join(dir('templates'), `${made.id}.json`), 'utf8')));
    assert.deepStrictEqual(
      [file.v, wiresIn(file.wires).map(style), 'links' in file],
      [BOARD_FORMAT, [BOTH_STYLE], false],
      'and so does the file in the templates folder',
    );
    const cards = [
      { id: 'ta', type: 'note', x: 0, y: 0, w: 200, h: 100, body: 'Zqta' },
      { id: 'tb', type: 'note', x: 300, y: 0, w: 200, h: 100, body: 'Zqtb' },
    ];
    const tpl = (v: number, own: Record<string, unknown>) => ({
      id: `t-${v}`,
      name: `Zq${v}`,
      mode: 'add',
      v,
      cards,
      ...own,
    });
    const used = async (t: ReturnType<typeof tpl>) => {
      const had = await ids();
      await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add').then(() => {}), t);
      await still(page);
      return (await wiresNow()).filter(w => !had.has(w.id));
    };
    const wire = { id: 'x', a: 'ta', b: 'tb', arrow: true, dash: true, label: 'Zqtemplate' };
    assert.deepStrictEqual(
      (await used(tpl(7, { links: [wire] }))).map(w => [w.label, w.dash, w.arrow]),
      [['Zqtemplate', true, true]],
      'a template of format 7 has its links drawn as wires between the new cards',
    );
    assert.deepStrictEqual(
      (await used(tpl(BOARD_FORMAT, { wires: [wire] }))).map(w => w.label),
      ['Zqtemplate'],
      'one of the current format is used as it is',
    );
    assert.deepStrictEqual(
      await used(tpl(BOARD_FORMAT, { links: [wire] })),
      [],
      'and a stray links on it draws nothing',
    );
    const before = await cardsOnPage();
    await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add').then(() => {}), made);
    await still(page);
    assert.strictEqual((await cardsOnPage()) - before, 2, 'the template saved above brings its two cards');
  });

  await check('the board file holds wires and trayWires, and no links', async () => {
    await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
      polling: 50,
    });
    await flush();
    const disk = readBoards(l.data).find(b => b.id === 'wf');
    assert.ok(disk, 'the board is saved');
    assert.deepStrictEqual(
      [
        disk.v,
        wiresIn(disk.wires).length > 5,
        wiresIn(disk.trayWires).map(w => w.id),
        Object.keys(disk).filter(k => /link/i.test(k)),
      ],
      [BOARD_FORMAT, true, ['tw'], []],
      'the file says its format, holds the wires and the one in Unsorted under their names, and no key says links',
    );
    assert.deepStrictEqual(
      wiresIn(disk.wires).find(w => w.id === 'wb'),
      BOTH,
      'with every part of a wire kept',
    );
    await reload();
    assert.deepStrictEqual(
      [(await held()).wires.includes('wb'), (await held()).trayWires, (await look('wb')).label],
      [true, ['tw'], 'talks to'],
      'and it opens again drawing them',
    );
  });

  await check('a zip keeps them: out, and in as a second board', async () => {
    await flush();
    const zipPath = path.join(l.data, 'Wired.fenmyr.zip');
    await dialogsAnswer(app, zipPath, null);
    const dialog = await exportRow(page, 'Wired');
    await dialog.ok();
    await saidSaved(page, 'Wired');
    await importFromHome(app, page, zipPath, 'Wired 2');
    const copy = readBoards(l.data).find(b => b.id !== 'wf' && b.name === 'Wired 2');
    assert.ok(copy, 'the zip came in as a board of its own');
    assert.deepStrictEqual(
      [
        copy.v,
        wiresIn(copy.wires).find(w => w.id === 'wb'),
        wiresIn(copy.trayWires).map(w => w.id),
        Object.keys(copy).filter(k => /link/i.test(k)),
      ],
      [BOARD_FORMAT, BOTH, ['tw'], []],
      'the board that came back holds its wires and Unsorted’s under their names, with every part of a wire',
    );
    assert.deepStrictEqual(
      [(await look('wb')).label, await heads('wb')],
      ['talks to', ['start', 'end']],
      'and opens drawing them',
    );
  });

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT WIRES PAGE OK');
} finally {
  await l.close();
}
