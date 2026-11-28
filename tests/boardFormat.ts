// A board, a template and a copy say which format they were written in (`v`; none means 1), and opening one from an older
// format renames what it called things then. A record of the current format is left as it is, and one from a newer format
// is left as it is with its own `v`. The first half has no app running; the second opens one for what the page writes.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT, formatOf, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { parseBoard, storedBoard } from '../src/shared/model.ts';
import { launch } from './support/launch.ts';
import { board, card, rec } from './support/zipKit.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const open = (raw: unknown) => {
  const b = parseBoard(raw);
  assert.ok(b, 'a board file opens');
  return b;
};

assert.strictEqual(BOARD_FORMAT, 2, 'the format this build writes');

// a board from before the format had a version: nothing in it changes but that it now says so
const old = board('b1', { cards: [card('n', 'note', { text: 'hi' })], tray: [card('t', 'note', { text: 'tray' })] });
assert.deepStrictEqual(json(open(old)), { ...old, v: BOARD_FORMAT }, 'a board with no v opens as the current format');
assert.deepStrictEqual(json(storedBoard(open(old))), { ...old, v: BOARD_FORMAT }, 'and saves back with v');
assert.strictEqual(
  rec(storedBoard(board('fresh'))).v,
  BOARD_FORMAT,
  'a board made in the app, which has no v yet, saves as the current format',
);
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading twice is upgrading once');

// a format that isn't a positive whole number is the first
for (const v of [0, -1, 1.5, '2', null, true, Number.NaN])
  assert.strictEqual(open({ ...old, v }).v, BOARD_FORMAT, `a v of ${String(v)} is format 1, so the board is upgraded`);
assert.deepStrictEqual([formatOf({}), formatOf({ v: 1 }), formatOf({ v: 2 }), formatOf({ v: 7 })], [1, 1, 2, 7]);

// the current format is left as it is
const current = board('b3', { v: BOARD_FORMAT, cards: [card('n', 'note', { text: 'hi' })] });
assert.deepStrictEqual(json(open(current)), current, 'a format 2 board is not touched');
assert.deepStrictEqual(json(storedBoard(open(current))), current, 'and it saves back the same');

// a newer format is left as it is, and keeps its own v
const newer = board('b4', { v: 3, cards: [card('n', 'note', { text: 'later' })] });
assert.deepStrictEqual(json(open(newer)), newer, 'a format 3 board is not upgraded, and keeps v 3');
assert.deepStrictEqual(json(storedBoard(open(newer))), newer, 'and saves back as format 3');
assert.deepStrictEqual(json(storedBoard(json(newer))), newer, 'whether or not it was read first');

// the machinery, with rows of its own, since the table holds none yet
const rows = {
  cards: [
    { type: '*', from: 'a', to: 'b' },
    { type: '*', from: 'b', to: 'c' },
    { type: 'note', from: 'x', to: 'y' },
    { type: 'note', from: 'p', to: 'q' },
  ],
  board: [
    { from: 'links', to: 'wires' },
    { from: 'old', to: 'kept' },
  ],
} as const;
const note = { id: 'n', type: 'note', a: 1, x: 2, p: 3, q: 'already' };
assert.deepStrictEqual(
  upgradeCard(note, 1, rows),
  { id: 'n', type: 'note', c: 1, y: 2, q: 'already' },
  'rows apply in order, a row for every type applies to a note, and a part is not moved onto a name in use',
);
assert.deepStrictEqual(
  upgradeCard({ id: 't', type: 'todo', a: 1, x: 2 }, 1, rows),
  { id: 't', type: 'todo', c: 1, x: 2 },
  'a row for one type leaves the others',
);
assert.deepStrictEqual(upgradeCard(note, BOARD_FORMAT, rows), note, 'a card of the current format is left as it is');
assert.deepStrictEqual(upgradeCard(note, 3, rows), note, 'so is one of a newer format');
assert.deepStrictEqual(
  [upgradeCard('text', 1, rows), upgradeCard(null, 1, rows), upgradeCard([1], 1, rows)],
  ['text', null, [1]],
  'what is not a card record is handed back',
);
const was = json(note);
upgradeCard(note, 1, rows);
assert.deepStrictEqual(note, was, 'the card it was given is not changed');
const file = { id: 'b', links: [1], old: 5, kept: 6, cards: [note], tray: [note] };
assert.deepStrictEqual(
  upgradeBoard(file, rows),
  {
    id: 'b',
    v: BOARD_FORMAT,
    wires: [1],
    kept: 6,
    cards: [{ id: 'n', type: 'note', c: 1, y: 2, q: 'already' }],
    tray: [{ id: 'n', type: 'note', c: 1, y: 2, q: 'already' }],
  },
  'a board row renames the board’s own part, only onto a free name, and its cards and tray are upgraded',
);
assert.deepStrictEqual(
  upgradeBoard({ ...file, v: 2 }, rows),
  { ...file, v: 2 },
  'a board of the current format is left as it is',
);
assert.deepStrictEqual(
  upgradeBoard({ ...file, v: 3 }, rows),
  { ...file, v: 3 },
  'and so is a newer one, with its own v',
);

// the page: what it writes carries v
const onPage = board('b1', {
  cards: [
    card('n1', 'note', { x: 100, y: 100, text: 'Delete me', r: 0 }),
    card('lk', 'link', { x: 100, y: 300, r: 0, url: 'https://example.com/page', title: 'Example' }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1' });
const { page } = l;
const read = (...parts: string[]) => JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', ...parts), 'utf8'));
try {
  assert.strictEqual(
    await page.evaluate(() => window.__fenmyr.curBoard()?.v),
    BOARD_FORMAT,
    'a board opens as the current format',
  );
  await page.evaluate(() => window.__fenmyr.selectOnly(['n1']));
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  assert.strictEqual(read('boards', 'b1.json').v, BOARD_FORMAT, 'the board file it writes says its format');

  const made = await page.evaluate(async () => {
    const t = await window.__fenmyr.saveAsTemplate('Mine', ['lk'], { desc: '', mode: 'add' });
    return t ? JSON.parse(JSON.stringify(t)) : null;
  });
  assert.ok(made, 'a template is saved');
  assert.deepStrictEqual(
    [made.v, read('templates', `${made.id}.json`).v],
    [BOARD_FORMAT, BOARD_FORMAT],
    'a template says its format, in the file too',
  );

  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['lk']);
    window.__fenmyr.copyCards();
  });
  const clip = await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:clip') ?? 'null'));
  assert.strictEqual(clip?.v, BOARD_FORMAT, 'a copy says its format');
  assert.deepStrictEqual(l.errors, [], 'and the page raised no error');
  console.log('BOARD FORMAT OK');
} finally {
  await l.close();
}
