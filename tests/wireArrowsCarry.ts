// A wire of both is kept whole, with its style and the words on it, by every path that carries a wire: a save and a reload, undo and redo
// (a change and a delete), an Alt-drag copy, copy and paste and a paste of the copy read back after a reload, a template
// of its cards as saved and as used, Duplicate on its board, and a zip out and in. So is an angled wire with its turn.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openZip } from '../src/shared/fenmyrZip.ts';
import type { Wire } from '../src/shared/model.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';
import { BOTH, BOTH_STYLE, check, style, wireKit, wiresBoard, wiresIn } from './support/wireKit.ts';
import { dialogsAnswer, rec } from './support/zipKit.ts';
import { exportRow, importFromHome, readBoards, saidSaved } from './support/zipUi.ts';

// an angled wire between the same two cards, with a turn that is not the default
const ANGLED: Wire = { id: 'wg', a: 'A', b: 'B', angled: true, turn: 0.3 };
const ANGLED_STYLE = style(ANGLED);
const withAngled = { ...wiresBoard, links: [...wiresBoard.links, ANGLED] };
const l = await launch({ boards: [withAngled], open: 'wires' });
const { page } = l;
const { board, wiresNow, wireNow, ids, open, select, heads } = wireKit(page);

const picked = async (how: 'none' | 'end' | 'both') => {
  await page.click('#selbar [data-pop="warr"]');
  await page.click(`#selbar [data-wb="arrow:${how}"]`);
  await still(page);
};
// every wire of both, or every angled wire, on the board as it stands: the one the board began with, and any a path made
const bothWires = async (except: ReadonlySet<string> = new Set()) =>
  (await wiresNow()).filter(x => x.arrow === 'both' && !except.has(x.id));
const angledWires = async (except: ReadonlySet<string> = new Set()) =>
  (await wiresNow()).filter(x => x.angled === true && !except.has(x.id));
const flush = () => page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
const reload = async () => {
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await still(page);
};

await check('a wire of both survives a save and a reload', async () => {
  await flush();
  const disk = readBoards(l.data).find(b => b.id === 'wires');
  assert.deepStrictEqual(
    wiresIn(disk?.wires).find(x => x.id === 'wb'),
    BOTH,
    'the file holds the wire whole',
  );
  assert.deepStrictEqual(
    wiresIn(disk?.wires).find(x => x.id === 'wg'),
    ANGLED,
    'and the angled wire with its turn',
  );
  await reload();
  assert.deepStrictEqual(await wireNow('wb'), BOTH, 'it comes back whole');
  assert.deepStrictEqual(await wireNow('wg'), ANGLED, 'and so does an angled wire with its turn');
  assert.deepStrictEqual(await heads('wb'), ['start', 'end'], 'with its two heads');
  assert.deepStrictEqual(
    await wireNow('wf'),
    { id: 'wf', a: 'D', b: 'B', arrow: false },
    'and a wire of false as it was',
  );
});

await check('undo and redo keep a wire of both, one changed and one deleted', async () => {
  await select('wb');
  await still(page);
  await picked('none');
  assert.strictEqual((await wireNow('wb'))?.arrow, undefined, 'none took the arrow off');
  await page.keyboard.press('Control+z');
  await still(page);
  assert.deepStrictEqual(await wireNow('wb'), BOTH, 'undo puts both back');
  assert.deepStrictEqual(await heads('wb'), ['start', 'end'], 'with two heads');
  await page.keyboard.press('Control+Shift+z');
  await still(page);
  assert.strictEqual((await wireNow('wb'))?.arrow, undefined, 'redo takes it off again');
  await page.keyboard.press('Control+z');
  await still(page);
  await select('wb');
  await page.keyboard.press('Delete');
  await still(page);
  assert.strictEqual(await wireNow('wb'), undefined, 'Delete removes the wire');
  await page.keyboard.press('Control+z');
  await still(page);
  assert.deepStrictEqual(await wireNow('wb'), BOTH, 'and undo brings it back whole');
  await page.keyboard.press('Control+Shift+z');
  await still(page);
  assert.strictEqual(await wireNow('wb'), undefined, 'redo deletes it again');
  await page.keyboard.press('Control+z');
  await still(page);
  assert.deepStrictEqual(await wireNow('wb'), BOTH, 'and a last undo leaves it as it began');
});

await check('undo and redo keep an angled wire and its turn, one changed and one deleted', async () => {
  await select('wg');
  await still(page);
  await page.click('#selbar [data-wb="curve"]');
  await still(page);
  assert.deepStrictEqual(await wireNow('wg'), { id: 'wg', a: 'A', b: 'B', turn: 0.3 }, 'Curved took angled off');
  await page.keyboard.press('Control+z');
  await still(page);
  assert.deepStrictEqual(await wireNow('wg'), ANGLED, 'undo puts it back angled, with its turn');
  await page.keyboard.press('Control+Shift+z');
  await still(page);
  assert.strictEqual((await wireNow('wg'))?.angled, undefined, 'redo takes it off again');
  await page.keyboard.press('Control+z');
  await still(page);
  await select('wg');
  await page.keyboard.press('Delete');
  await still(page);
  assert.strictEqual(await wireNow('wg'), undefined, 'Delete removes the wire');
  await page.keyboard.press('Control+z');
  await still(page);
  assert.deepStrictEqual(await wireNow('wg'), ANGLED, 'and undo brings it back whole');
  await page.keyboard.press('Control+Shift+z');
  await still(page);
  assert.strictEqual(await wireNow('wg'), undefined, 'redo deletes it again');
  await page.keyboard.press('Control+z');
  await still(page);
  assert.deepStrictEqual(await wireNow('wg'), ANGLED, 'and a last undo leaves it as it began');
});

// the wires a path made, whichever cards they join: new ids, the style and both heads kept, and the angled wire and its turn
const madeBy = async (how: string, path: () => Promise<void>) => {
  const had = await ids();
  await path();
  await still(page);
  const made = await bothWires(had),
    angled = await angledWires(had);
  assert.strictEqual(made.length, 1, `${how} makes one wire of both, not ${made.length}`);
  assert.strictEqual(angled.length, 1, `${how} makes one angled wire, not ${angled.length}`);
  return { both: made[0], angled: angled[0] };
};
const copied = ({ both, angled }: { both: Wire | undefined; angled: Wire | undefined }) => {
  assert(both, 'there is a copy');
  assert.deepStrictEqual(style(both), BOTH_STYLE, 'it keeps its style and both ends’ arrowheads');
  assert(!['A', 'B'].includes(both.a) && !['A', 'B'].includes(both.b), 'between the copies, not the originals');
  assert(angled, 'there is a copy of the angled wire');
  assert.deepStrictEqual(style(angled), ANGLED_STYLE, 'it keeps its angle and its turn');
  assert(!['A', 'B'].includes(angled.a) && !['A', 'B'].includes(angled.b), 'between the copies too');
};

await check('a wire of both is kept by an Alt-drag copy of its two cards', async () => {
  await page.evaluate(() => window.__fenmyr.selectOnly(['A', 'B']));
  const at = await rect(page, '#cards .card[data-id="A"]');
  copied(
    await madeBy('an Alt-drag copy', async () => {
      await page.keyboard.down('Alt');
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.mouse.down();
      await page.mouse.move(at.x + at.width / 2 + 60, at.y + at.height / 2 + 140, { steps: 6 });
      await page.mouse.up();
      await page.keyboard.up('Alt');
    }),
  );
});

await check('a wire of both is kept by copy and paste, and by a paste of a copy read back after a reload', async () => {
  await page.evaluate(() => window.__fenmyr.selectOnly(['A', 'B']));
  copied(
    await madeBy('a paste', () =>
      page.evaluate(() => {
        window.__fenmyr.copyCards();
        window.__fenmyr.pasteCards();
      }),
    ),
  );
  await flush();
  await reload();
  copied(await madeBy('a paste after a reload', () => page.evaluate(() => window.__fenmyr.pasteCards())));
});

await check('a wire of both is kept by a template of its cards, as saved and as used', async () => {
  const template = await page.evaluate(() =>
    window.__fenmyr.saveAsTemplate('Both ways', ['A', 'B'], { desc: '', mode: 'add' }),
  );
  assert(template, 'the template is saved');
  assert.deepStrictEqual(
    wiresIn(template.wires).map(style),
    [BOTH_STYLE, ANGLED_STYLE],
    'it holds the wires, as they were on the board',
  );
  const stored = await page.evaluate(async () => (await window.Fenmyr.templates()).find(t => t.name === 'Both ways'));
  assert.deepStrictEqual(wiresIn(stored?.wires).map(style), [BOTH_STYLE, ANGLED_STYLE], 'and the host keeps them so');
  copied(
    await madeBy('using the template', () =>
      page.evaluate(t => window.__fenmyr.useTemplate(t, 'add').then(() => {}), template),
    ),
  );
  await page.evaluate(t => window.__fenmyr.useTemplate(t, 'new').then(() => {}), template);
  await still(page);
  assert.notStrictEqual((await board()).id, 'wires', 'a template that opens as a board makes a new one');
  assert.deepStrictEqual(
    (await wiresNow()).map(style),
    [BOTH_STYLE, ANGLED_STYLE],
    'with the wires as the template held them',
  );
  await open('wires');
});

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-wire-arrows-'));

await check('a wire of both is kept by Duplicate on its board, and by a zip out and in', async () => {
  await flush();
  await page
    .locator('#boards .board-row', { hasText: /^Wires$/ })
    .first()
    .click({ button: 'right' });
  await page.locator('#rowMenu [data-m="dup"]').click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#boards .board-row')].some(r => r.textContent?.trim() === 'Wires copy'),
  );
  const copy = readBoards(l.data).find(b => b.name === 'Wires copy');
  assert.deepStrictEqual(
    wiresIn(copy?.wires).find(x => x.id === 'wb'),
    BOTH,
    'the copy of the board holds the wire whole',
  );
  assert.deepStrictEqual(
    wiresIn(copy?.wires).find(x => x.id === 'wg'),
    ANGLED,
    'and the angled wire with its turn',
  );

  const zipPath = path.join(out, 'Wires.fenmyr.zip');
  await dialogsAnswer(l.app, zipPath, null);
  const dialog = await exportRow(page, 'Wires');
  await dialog.ok();
  await saidSaved(page, 'Wires');
  const zip = openZip(new Uint8Array(fs.readFileSync(zipPath)), true);
  const inZip = rec(JSON.parse(Buffer.from(zip.json['boards/wires.json'] ?? []).toString()));
  assert.deepStrictEqual(
    wiresIn(inZip.wires).find(x => x.id === 'wb'),
    BOTH,
    'the zip holds it whole',
  );
  assert.deepStrictEqual(
    wiresIn(inZip.wires).find(x => x.id === 'wg'),
    ANGLED,
    'and the angled wire with its turn',
  );
  await importFromHome(l.app, page, zipPath, 'Wires 2');
  await still(page);
  const back = readBoards(l.data).find(b => b.name === 'Wires 2');
  assert.deepStrictEqual(
    wiresIn(back?.wires).find(x => x.id === 'wb'),
    BOTH,
    'and the board opened from it has it whole',
  );
  assert.deepStrictEqual(
    wiresIn(back?.wires).find(x => x.id === 'wg'),
    ANGLED,
    'and the angled wire with its turn',
  );
});

assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
fs.rmSync(out, { recursive: true, force: true });
console.log('WIRE ARROWS CARRY OK');
