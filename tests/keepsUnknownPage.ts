// A board a newer Fenmyr wrote, opened and worked on here: each card, wire and the board keep the fields this build
// doesn't know and the values it can't read, through a change, undo, Myra's edit, copy and paste, and a template; and the
// library keeps its own when a folder is added.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { typesWith } from '../src/shared/cardTypes.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';
import { lostFromBoard, lostFromCards, STRAY, strayBoard, strayTypes } from './support/strayBoard.ts';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-stray-'));
process.on('exit', () => fs.rmSync(data, { recursive: true, force: true }));
const library = {
  stray: STRAY,
  projects: [{ id: 'p', name: 'Garden', stray: STRAY }],
  folders: [{ id: 'f', name: 'Plans', project: 'p', stray: STRAY, kind: 'future' }],
  order: {},
};
fs.mkdirSync(path.join(data, 'fenmyr'), { recursive: true });
fs.writeFileSync(path.join(data, 'fenmyr', 'folders.json'), JSON.stringify(library));
const other = { id: 'other', name: 'Other', cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 100, body: 'x' }] };
const l = await launch({ data, boards: [strayBoard(), other], open: 'stray' });
const { page } = l;
const c = checks();
const onDisk = (...p: string[]): unknown => JSON.parse(fs.readFileSync(path.join(data, 'fenmyr', ...p), 'utf8'));
const board = (id: string) => onDisk('boards', `${id}.json`);
const cardsOf = (b: unknown): unknown[] => {
  const cards: unknown = typeof b === 'object' && b !== null ? Reflect.get(b, 'cards') : [];
  return Array.isArray(cards) ? cards : [];
};
const x = () => page.evaluate(() => window.__fenmyr.curBoard().cards.find(c => c.id === 'c-note')?.x);

await c.check('a change, saved, keeps them', async () => {
  const was = await x();
  const box = await page.locator('#cards [data-id="c-note"]').boundingBox();
  assert(box);
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await quiet(page);
  assert.notStrictEqual(await x(), was, 'the note moved');
  assert.deepStrictEqual(lostFromBoard(board('stray')), []);
});

await c.check('so does undo', async () => {
  const was = await x();
  await page.keyboard.press('Control+z');
  await quiet(page);
  assert.notStrictEqual(await x(), was, 'the move was undone');
  assert.deepStrictEqual(lostFromBoard(board('stray')), []);
});

await c.check('and Myra’s edit', async () => {
  await page.evaluate(() => window.__fenmyr.applyMyra({ say: 'Done', edit: [{ id: 'c-note', body: 'Zqnew' }] }, 'q'));
  await quiet(page);
  assert.match(JSON.stringify(board('stray')), /Zqnew/);
  assert.deepStrictEqual(lostFromBoard(board('stray')), []);
});

await c.check('a template keeps them, and so do the cards it puts on a board', async () => {
  // a template leaves files and other boards out, and keeps a picture as an empty spot
  const kept = strayTypes().filter(t => t !== 'image' && !typesWith('notInTemplates').includes(t));
  const made = await page.evaluate(() => window.__fenmyr.saveAsTemplate('Zq stray', null, { desc: '', mode: 'add' }));
  assert(made);
  assert.deepStrictEqual(lostFromCards(cardsOf(onDisk('templates', `${made.id}.json`)), kept), []);
  await page.evaluate(() => window.__fenmyr.openBoard('other'));
  await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add').then(() => {}), made);
  await quiet(page);
  // the cards it put there, not the note the board had
  const put = cardsOf(board('other')).filter(c => Reflect.get(Object(c), 'id') !== 'n');
  assert.deepStrictEqual(lostFromCards(put, kept), []);
});

await c.check('copied and pasted onto another board, they keep them', async () => {
  await page.evaluate(() => window.__fenmyr.openBoard('stray'));
  await page.evaluate(() => {
    window.__fenmyr.selectOnly(window.__fenmyr.curBoard().cards.map(c => c.id));
    window.__fenmyr.copyCards();
  });
  await page.evaluate(() => window.__fenmyr.openBoard('other'));
  await page.evaluate(() => window.__fenmyr.pasteCards());
  await quiet(page);
  const pasted = cardsOf(board('other')).slice(-strayTypes().length);
  assert.deepStrictEqual(lostFromCards(pasted), []);
});

await c.check('the library, saved with a new folder, keeps them', async () => {
  const was = fs.readFileSync(path.join(data, 'fenmyr', 'folders.json'), 'utf8');
  await page.evaluate(() => window.__fenmyr.createFolder({ project: 'p', folder: null }, 'Zq').then(() => {}));
  await quiet(page);
  assert.notStrictEqual(fs.readFileSync(path.join(data, 'fenmyr', 'folders.json'), 'utf8'), was, 'it was saved');
  const lib = onDisk('folders.json');
  assert.deepStrictEqual(Reflect.get(Object(lib), 'stray'), STRAY, 'its own field');
  const [f] = Reflect.get(Object(lib), 'folders');
  assert.deepStrictEqual([f.stray, f.kind], [STRAY, 'future'], 'the folder’s, and its kind');
  assert.deepStrictEqual(Reflect.get(Object(lib), 'projects')[0].stray, STRAY, 'the project’s');
});

await l.close();
c.done();
