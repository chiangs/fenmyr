// A board, a template and a copy say which format they were written in (`v`; none means 1), and opening one from an older
// format renames what it called things then. Format 1 to 2 renames a link's and a Spotify card's `desc` to `description`
// (format 2 to 3 is in tests/boardFormatTitles.ts).
// A record of the current format is left as it is, even with a stray old name in it, and one from a newer format is left
// as it is with its own `v`. Myra's reply check and the words of her summary read it as description too. No app runs here;
// tests/boardFormatPage.ts opens one.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT, formatOf, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { summaryLines } from '../src/shared/changeSummary.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import { FORMAT, readZip } from '../src/shared/fenmyrZip.ts';
import { type Card, parseBoard, readCards } from '../src/shared/model.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { storedBoard } from '../src/shared/stored.ts';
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

// the number itself is pinned in tests/boardFormatNames.ts, the test of the newest step
assert.ok(BOARD_FORMAT >= 3, 'the format this build writes is after the second step');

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
for (const v of [0, -1, 1.5, 2.5, Number.POSITIVE_INFINITY, '2', null, true, Number.NaN])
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
assert.deepStrictEqual(
  json(parseBoard(current)),
  current,
  'a board of the current format is not touched, a stray desc and all',
);
assert.deepStrictEqual(json(storedBoard(open(current))), current, 'and it saves back the same');

// a newer format is left as it is, and keeps its own v
const newerFormat = BOARD_FORMAT + 1;
const newer = board('b-later', {
  v: newerFormat,
  cards: [link('l', { desc: 'later' })],
  tray: [link('t', { desc: 'later' })],
});
assert.deepStrictEqual(json(parseBoard(newer)), newer, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(newer))), newer, 'and saves back in that format');
assert.deepStrictEqual(json(storedBoard(json(newer))), newer, 'whether or not it was read first');

// the machinery, with one step of its own, since the table holds a card rename only so far
const rows = [
  {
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
  },
] as const;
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
assert.deepStrictEqual(upgradeCard(note, rows.length + 1, rows), note, 'a card of the current format is left as it is');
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
    v: rows.length + 1,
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
// two steps: a record saved in the format between them takes only the second, which is why a later rename is a new step
const steps = [
  { cards: [{ type: 'note', from: 'name', to: 'title' }], board: [{ from: 'links', to: 'wires' }] },
  { cards: [{ type: 'note', from: 'text', to: 'body' }], board: [{ from: 'tray', to: 'held' }] },
] as const;
const mid = { id: 'n', type: 'note', name: 'kept as it is', text: 'words' };
assert.deepStrictEqual(
  upgradeCard(mid, 2, steps),
  { id: 'n', type: 'note', name: 'kept as it is', body: 'words' },
  'a card saved in format 2 takes the step from 2 to 3 and not the one from 1 to 2',
);
assert.deepStrictEqual(
  upgradeCard(mid, 1, steps),
  { id: 'n', type: 'note', title: 'kept as it is', body: 'words' },
  'a card saved in format 1 takes both steps, in order',
);
assert.deepStrictEqual(
  upgradeBoard({ id: 'b', v: 2, links: [1], tray: [mid] }, steps),
  { id: 'b', v: 3, links: [1], held: [{ id: 'n', type: 'note', name: 'kept as it is', body: 'words' }] },
  'a board saved in format 2 takes only the later step, for its cards and its own parts, and opens as format 3',
);

// Myra: her reply check reads a link's note as description and only as words, and a link whose description she changed
// reads as reworded
assert.deepStrictEqual(
  [
    parseReply({ edit: [{ id: 'l', description: 'Zq' }] }).edit?.[0]?.description,
    parseReply({ edit: [{ id: 'l', description: 7 }] }).edit?.[0]?.description,
  ],
  ['Zq', undefined],
  'her reply check reads description as words',
);
const linkWith = (description: string): Card => ({
  id: 'lk',
  type: 'link',
  x: 0,
  y: 0,
  w: 260,
  h: 140,
  url: 'https://example.com/page',
  title: 'Example',
  description,
});
const [wasLink, nowLink] = [linkWith('Zq before'), linkWith('Zq after')].map(c =>
  listsOf({ cards: [c], tray: [], wires: [], trayWires: [] }),
);
const reworded = wasLink && nowLink && recordOf(wasLink, nowLink);
assert.deepStrictEqual(
  reworded && summaryLines(reworded, changeSet(reworded, { named: new Set(['lk']), skipped: [] })),
  ['✎ 1 link reworded'],
  'a link with only its description changed reads as reworded',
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
    'description' in rec(readCards(held, BOARD_FORMAT)[0]),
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
  [BOARD_FORMAT, newerFormat],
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

console.log('BOARD FORMAT OK');
