// A board, a template and a copy say which format they were written in (`v`; none means 1), and opening one from an older
// format renames what it called things then. Format 1 to 2 renames a link's and a Spotify card's `desc` to `description`.
// A record of the current format is left as it is, even with a stray old name in it, and one from a newer format is left
// as it is with its own `v`. The first half has no app running; the second opens one for what the page reads and writes.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT, formatOf, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { FORMAT, readZip } from '../src/shared/fenmyrZip.ts';
import { parseBoard, readCards, storedBoard } from '../src/shared/model.ts';
import { launch } from './support/launch.ts';
import { board, byId, card, manifestFor, rec, zipOf } from './support/zipKit.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const link = (id: string, more: Record<string, unknown> = {}) =>
  card(id, 'link', { url: 'https://example.com/page', title: 'Example', ...more });
const spotify = (id: string, more: Record<string, unknown> = {}) =>
  card(id, 'spotify', { url: 'https://open.spotify.com/track/abc', title: 'Song', ...more });
const open = (raw: unknown) => {
  const b = parseBoard(raw);
  assert.ok(b, 'a board file opens');
  return b;
};
const trayOf = (b: Record<string, unknown>, id: string) =>
  (Array.isArray(b.tray) ? b.tray : []).map(rec).find(c => c.id === id) ?? {};

assert.strictEqual(BOARD_FORMAT, 2, 'the format this build writes');

// a board from before the format had a version
const old = board('b1', {
  cards: [
    card('n', 'note', { text: 'hi', desc: 'not a link' }),
    link('l', { desc: 'Zqdesc' }),
    spotify('s', { desc: 'Track' }),
  ],
  tray: [link('t', { desc: 'Zqtray' })],
});
const opened = parseBoard(old);
assert.ok(opened, 'a format 1 board opens');
assert.strictEqual(opened.v, BOARD_FORMAT, 'it opens as the current format');
assert.deepStrictEqual(
  [byId(opened, 'l').description, 'desc' in byId(opened, 'l')],
  ['Zqdesc', false],
  'a link opens with description, and no desc',
);
assert.deepStrictEqual(
  [byId(opened, 's').description, 'desc' in byId(opened, 's')],
  ['Track', false],
  'a Spotify card does too',
);
assert.deepStrictEqual(
  [trayOf(opened, 't').description, 'desc' in trayOf(opened, 't')],
  ['Zqtray', false],
  'and one in the tray',
);
assert.strictEqual(byId(opened, 'n').desc, 'not a link', 'a row names its types: any other card keeps its desc');

const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back with v');
assert.deepStrictEqual(
  [byId(saved, 'l'), byId(saved, 's'), trayOf(saved, 't')].map(c => 'desc' in c),
  [false, false, false],
  'and no desc on a link, a Spotify card or one in the tray',
);
assert.deepStrictEqual(
  [byId(saved, 'l').description, trayOf(saved, 't').description],
  ['Zqdesc', 'Zqtray'],
  'it saves back with description, its tray too',
);
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading twice is upgrading once');
assert.strictEqual(
  rec(storedBoard(board('fresh'))).v,
  BOARD_FORMAT,
  'a board made in the app, which has no v yet, saves as the current format',
);

// a format that isn't a positive whole number is the first
for (const v of [0, -1, 1.5, '2', null, true, Number.NaN])
  assert.strictEqual(
    byId(parseBoard({ ...old, v }) ?? {}, 'l').description,
    'Zqdesc',
    `a v of ${String(v)} is format 1, so the board is upgraded`,
  );
assert.deepStrictEqual([formatOf({}), formatOf({ v: 1 }), formatOf({ v: 2 }), formatOf({ v: 7 })], [1, 1, 2, 7]);

// both names on one card: the new one wins, and the old one goes
const both = parseBoard(board('b2', { cards: [link('l', { desc: 'old', description: 'new' })] }));
assert.deepStrictEqual(
  [byId(both ?? {}, 'l').description, 'desc' in byId(both ?? {}, 'l')],
  ['new', false],
  'a part moves only when its new name is free, and the old name goes either way',
);

// the current format is left as it is
const current = board('b3', {
  v: BOARD_FORMAT,
  cards: [link('l', { desc: 'stray' })],
  tray: [link('t', { desc: 'tray' })],
});
assert.deepStrictEqual(json(parseBoard(current)), current, 'a format 2 board is not touched, a stray desc and all');
assert.deepStrictEqual(json(storedBoard(open(current))), current, 'and it saves back the same');

// a newer format is left as it is, and keeps its own v
const newer = board('b4', { v: 3, cards: [link('l', { desc: 'later' })], tray: [link('t', { desc: 'later' })] });
assert.deepStrictEqual(json(parseBoard(newer)), newer, 'a format 3 board is not upgraded, and keeps v 3');
assert.deepStrictEqual(json(storedBoard(open(newer))), newer, 'and saves back as format 3');
assert.deepStrictEqual(json(storedBoard(json(newer))), newer, 'whether or not it was read first');

// the machinery, with rows of its own, since the table holds a card rename only so far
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

// a template and a copy hold cards outside a board, and say their format the same way
const held = [link('l', { desc: 'Zqdesc' })];
assert.strictEqual(
  byId({ cards: readCards(held, formatOf({})) }, 'l').description,
  'Zqdesc',
  'a format 1 template or copy is upgraded',
);
assert.deepStrictEqual(
  [
    byId({ cards: readCards(held, formatOf({ v: BOARD_FORMAT })) }, 'l').desc,
    'description' in rec(readCards(held, 2)[0]),
  ],
  ['Zqdesc', false],
  'one of the current format is not',
);
assert.deepStrictEqual(
  readCards([{ id: 'u', type: 'wibble', x: 0, y: 0, w: 1, h: 1, desc: 'as it was' }], 1).map(c => rec(c).original),
  [{ id: 'u', type: 'wibble', x: 0, y: 0, w: 1, h: 1, desc: 'as it was' }],
  'a card this build can’t read is kept as it was',
);

// a zip from before the format opens, its boards upgraded; the zip's own format stays what it was
const fromZip = (files: Record<string, unknown>) => {
  const r = readZip(zipOf(manifestFor(Object.keys(files)), files));
  assert.ok(r.ok, 'a zip of boards is accepted');
  return r.value.boards.map(b => rec(b));
};
assert.strictEqual(FORMAT, 1, 'the zip’s layout is still the first');
const [fromOldZip] = fromZip({ b1: old });
assert.ok(
  fromOldZip && !('desc' in byId(fromOldZip, 'l')) && fromOldZip.v === BOARD_FORMAT,
  'a format 1 board in a zip is upgraded',
);
assert.strictEqual(byId(fromOldZip ?? {}, 'l').description, 'Zqdesc', 'a link in it has description');
assert.strictEqual(trayOf(fromOldZip ?? {}, 't').description, 'Zqtray', 'and one in its tray');
const [stays, later] = fromZip({ b3: current, b4: newer });
assert.deepStrictEqual(
  [stays, later].map(b => json(b).v),
  [BOARD_FORMAT, 3],
  'a zip’s boards of the current or a newer format keep their v',
);
assert.strictEqual(byId(stays ?? {}, 'l').desc, 'stray', 'and the current one is not touched');
const fixture = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'pr1-board.fenmyr.zip'));
const shipped = readZip(new Uint8Array(fixture));
assert.ok(shipped.ok && shipped.value.boards.length > 0, 'the zip saved before the format opens');
assert.deepStrictEqual(
  shipped.value.boards.map(b => b.v),
  shipped.value.boards.map(() => BOARD_FORMAT),
  'and each board in it is the current format',
);

// the page: a link shows its description, and what it writes carries v
const stale = {
  id: 'lk',
  type: 'link',
  x: 100,
  y: 300,
  w: 260,
  h: 140,
  r: 0,
  url: 'https://example.com/page',
  title: 'Example',
};
const onPage = board('b1', {
  cards: [card('n1', 'note', { x: 100, y: 100, text: 'Delete me', r: 0 }), { ...stale, desc: 'Zqold description' }],
  tray: [{ ...stale, id: 'tk', desc: 'Zqtray description' }],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1' });
const { page } = l;
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const reload = async () => {
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
};
const linkTitled = async (title: string) =>
  (await cardsOnPage()).find(c => c.type === 'link' && c.title === title) ?? {};
try {
  assert.strictEqual(
    await page.locator('#cards [data-id="lk"] .meta span').textContent(),
    'Zqold description',
    'a link on a format 1 board shows its description',
  );
  assert.strictEqual(
    await page.evaluate(() => window.__fenmyr.curBoard()?.v),
    BOARD_FORMAT,
    'and the board is open as the current format',
  );

  await page.evaluate(() => window.__fenmyr.selectOnly(['n1']));
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const onDisk = read(path.join(dir('boards'), 'b1.json'));
  assert.strictEqual(onDisk.v, BOARD_FORMAT, 'the board file it writes says its format');
  assert.deepStrictEqual(
    [byId(onDisk, 'lk').description, trayOf(onDisk, 'tk').description, JSON.stringify(onDisk).includes('"desc"')],
    ['Zqold description', 'Zqtray description', false],
    'with description on the link and the one in its tray, and no desc',
  );

  // a template: the one it writes, and the ones it reads
  await page.evaluate(() => window.__fenmyr.selectOnly(['lk']));
  const made = await page.evaluate(async () => {
    const t = await window.__fenmyr.saveAsTemplate('Mine', ['lk'], { desc: '', mode: 'add' });
    return t ? JSON.parse(JSON.stringify(t)) : null;
  });
  assert.ok(made, 'a template is saved');
  const tplFile = read(path.join(dir('templates'), `${made.id}.json`));
  assert.deepStrictEqual(
    [made.v, tplFile.v, byId(tplFile, 'lk').description],
    [BOARD_FORMAT, BOARD_FORMAT, 'Zqold description'],
    'a template says its format, in the file too',
  );
  const tpl = (title: string, more: Record<string, unknown>) => ({
    id: `t-${title}`,
    name: title,
    mode: 'add',
    links: [],
    cards: [link('a', { title, ...more })],
  });
  await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), tpl('Zqtplold', { desc: 'from format 1' }));
  await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), {
    ...tpl('Zqtplnow', { desc: 'stray' }),
    v: BOARD_FORMAT,
  });
  const [fromOld, fromNow] = [await linkTitled('Zqtplold'), await linkTitled('Zqtplnow')];
  assert.deepStrictEqual(
    [fromOld.description, 'desc' in fromOld],
    ['from format 1', false],
    'a format 1 template is upgraded when it is used',
  );
  assert.deepStrictEqual(
    [fromNow.desc, 'description' in fromNow],
    ['stray', false],
    'one that says it is the current format is not',
  );

  // a copy: the one it writes, and the ones it reads back after the app is opened again
  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['lk']);
    window.__fenmyr.copyCards();
  });
  const clip = await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:clip') ?? 'null'));
  assert.deepStrictEqual(
    [clip?.v, clip?.cards?.[0]?.description],
    [BOARD_FORMAT, 'Zqold description'],
    'a copy says its format',
  );
  const keep = (v: unknown, title: string, more: Record<string, unknown>) =>
    page.evaluate(([clip]) => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), [
      { v, from: 'elsewhere', text: title, links: [], cards: [link('c', { title, ...more })] },
    ] as const);
  await keep(undefined, 'Zqcopyold', { desc: 'from format 1' });
  await reload();
  await page.evaluate(() => window.__fenmyr.pasteCards());
  const pasted = await linkTitled('Zqcopyold');
  assert.deepStrictEqual(
    [pasted.description, 'desc' in pasted],
    ['from format 1', false],
    'a copy kept from format 1 is upgraded when it is pasted',
  );
  await keep(BOARD_FORMAT, 'Zqcopynow', { desc: 'stray' });
  await reload();
  await page.evaluate(() => window.__fenmyr.pasteCards());
  const same = await linkTitled('Zqcopynow');
  assert.deepStrictEqual(
    [same.desc, 'description' in same],
    ['stray', false],
    'a copy that says it is the current format is not',
  );
  assert.deepStrictEqual(l.errors, [], 'and the page raised no error');
  console.log('BOARD FORMAT OK');
} finally {
  await l.close();
}
