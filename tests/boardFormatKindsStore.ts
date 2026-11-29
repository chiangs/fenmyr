// What the app does with cards held outside a board, and the vault note, that name the five kinds of format 10 (`colour`,
// `voiceMemo`, `drawing`, `vaultNote` and `penShape`) by their old ids: a vault note of an older board still reads its note from
// the vault; a copy and a template of an older format are upgraded when pasted or used, and the ones the app makes say the new
// ids; the export dialog counts a voice memo and a vault note by the new ids, and a vault note's words go in the zip only when
// ticked; a zip made before this step comes in with the new ids. The step on its own is tests/boardFormatKinds.ts, and the board
// in the app is tests/boardFormatKindsPage.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import type { Template } from '../src/shared/ops.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { check } from './support/wireKit.ts';
import { board, byId, card, dialogsAnswer, manifestFor, rec, zipOf } from './support/zipKit.ts';
import { exportRow, importFromHome, readBoards, saidSaved } from './support/zipUi.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown> = {}) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
const STROKE = [
  [0, 0, 0],
  [50, 30, 5],
];
const SHAPE = [
  { x: 0, y: 0 },
  { x: 200, y: 40 },
  { x: 80, y: 120 },
];
// in format 1, as a board written before any of this
const oldCards = () => [
  at('sw', 'swatch', 60, 60, 120, 150, { hex: '#c0ffee', label: 'Zqcolour' }),
  at('au', 'audio', 220, 60, 290, 150, { title: 'Zqmemo', text: 'Zqmemowords', src: 'data:audio/webm;base64,AAAA' }),
  at('ik', 'ink', 560, 60, 100, 60, { pts: STROKE, ow: 100, oh: 60 }),
  at('vn', 'vnote', 720, 60, 300, 270, { vault: 'v1', path: 'Zqvaultnote.md', title: 'Zqvault' }),
  at('pt', 'path', 60, 300, 200, 120, { pts: SHAPE, closed: true, ow: 200, oh: 120 }),
];
const KINDS = ['colour', 'voiceMemo', 'drawing', 'vaultNote', 'penShape'];
// the parts a kind cannot be drawn without, whichever id it goes by
const needs = (type: string): Record<string, unknown> =>
  type === 'swatch' || type === 'colour'
    ? { hex: '#fff' }
    : type === 'ink' || type === 'drawing'
      ? { pts: STROKE, ow: 100, oh: 60 }
      : type === 'path' || type === 'penShape'
        ? { pts: SHAPE, ow: 200, oh: 120 }
        : {};
// the vault the app board may read, with the one note it shows, so a vault note keeps its words when the board opens
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-kinds-store-'));
const vaultDir = path.join(data, 'vault');
fs.mkdirSync(path.join(data, 'fenmyr'), { recursive: true });
fs.mkdirSync(vaultDir, { recursive: true });
fs.writeFileSync(
  path.join(vaultDir, 'Zqvaultnote.md'),
  '---\ntags: [zqvaulttag]\n---\nZqexcerpt words from the vault.\n',
);
fs.writeFileSync(
  path.join(data, 'fenmyr', 'vaults.json'),
  JSON.stringify({
    vaults: [{ id: 'v1', name: 'vault', path: vaultDir, obsidian: 'vault', off: [], obsidianFolder: false }],
  }),
);
// in the current format, as this build writes it
const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Zq export',
  cards: [
    at('sw', 'colour', 60, 60, 120, 150, { hex: '#c0ffee', name: 'Zqcolour' }),
    at('au', 'voiceMemo', 220, 60, 290, 150, {
      title: 'Zqmemo',
      transcript: 'Zqmemowords',
      src: 'data:audio/webm;base64,AAAA',
    }),
    at('ik', 'drawing', 560, 60, 100, 60, { pts: STROKE, ow: 100, oh: 60 }),
    at('vn', 'vaultNote', 720, 60, 300, 270, { vault: 'v1', path: 'Zqvaultnote.md', title: 'Zqvault' }),
    at('pt', 'penShape', 60, 300, 200, 120, { pts: SHAPE, closed: true, ow: 200, oh: 120 }),
  ],
  vaultAccess: [{ vault: 'v1', folders: [''], ai: false, write: false, writeTo: '' }],
  view: { x: 0, y: 0, z: 1 },
});
// in format 9, a vault note whose title the card has stale, on a board that may read the vault and on one that may not
const noted = (id: string, access: unknown[]) =>
  board(id, {
    v: 9,
    name: id,
    cards: [
      at('vn', 'vnote', 60, 60, 300, 270, { vault: 'v1', path: 'Zqvaultnote.md', title: 'Stale', color: 'lilac' }),
    ],
    vaultAccess: access,
    view: { x: 0, y: 0, z: 1 },
  });
const granted = noted('bv', [{ vault: 'v1', folders: [''], ai: false, write: false, writeTo: '' }]);
const l = await launch({ boards: [onPage, granted, noted('bn', [])], open: 'b1', data });
const { page, app } = l;

const typesIn = (cards: unknown) => (Array.isArray(cards) ? cards.map(c => rec(c).type) : []);
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const cardsNow = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard().cards)));
const flush = () => page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
const open = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard().id === id, id);
  await still(page);
};
const reload = async () => {
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await still(page);
};

try {
  await check(
    'a vault note of an older board still reads its note from the vault, and forgets it without a grant',
    async () => {
      await open('bv');
      await page.waitForFunction(() => document.querySelector('#cards .vn-title')?.textContent === 'Zqvaultnote');
      const read = await page.evaluate(() => {
        const c = window.__fenmyr.curBoard().cards.find(x => x.id === 'vn');
        return c?.type === 'vaultNote' ? [c.title, c.tags, c.excerpt?.includes('Zqexcerpt'), c.blocked] : null;
      });
      assert.deepStrictEqual(
        read,
        ['Zqvaultnote', ['zqvaulttag'], true, false],
        'a vault note the board may read has its title, tags and words read again from the file when the board opens',
      );
      await open('bn');
      await page.waitForFunction(() => !!document.querySelector('#cards .vn-gone'));
      assert.strictEqual(
        await page.evaluate(() => document.querySelector('#cards .vn-title')?.textContent),
        'Stale',
        'and one the board may not read keeps only its title and says it is blocked, as it always did',
      );
      await open('b1');
    },
  );

  await check(
    'a copy of an older format is upgraded when pasted, and one of the current format is read as it is',
    async () => {
      const pasted = async (clip: Record<string, unknown>) => {
        await page.evaluate(clip => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), clip);
        await reload();
        const had = new Set((await cardsNow()).map(c => c.id));
        await page.evaluate(() => window.__fenmyr.pasteCards());
        await still(page);
        return (await cardsNow()).filter(c => !had.has(c.id)).map(c => c.type);
      };
      const kinds = (types: string[]) => types.map((type, i) => at(`k${i}`, type, 40 * i, 0, 100, 80, needs(type)));
      assert.deepStrictEqual(
        await pasted({ v: 9, from: 'elsewhere', text: 'x', cards: kinds(['swatch', 'audio', 'ink', 'vnote', 'path']) }),
        KINDS,
        'a copy of format 9 is pasted as the new kinds',
      );
      assert.deepStrictEqual(
        await pasted({ from: 'elsewhere', text: 'x', cards: kinds(['swatch', 'ink', 'path']) }),
        ['colour', 'drawing', 'penShape'],
        'so is one of format 1',
      );
      assert.deepStrictEqual(
        await pasted({ v: BOARD_FORMAT, from: 'elsewhere', text: 'x', cards: kinds(KINDS) }),
        KINDS,
        'and one of the current format is pasted as it is',
      );
      await page.evaluate(() => window.__fenmyr.selectOnly(['sw', 'au', 'ik', 'vn', 'pt']));
      const clip = await page.evaluate(() => {
        window.__fenmyr.copyCards();
        return JSON.parse(localStorage.getItem('fenmyr:clip') ?? 'null');
      });
      assert.deepStrictEqual(
        [clip.v, clip.cards.map((c: Record<string, unknown>) => c.type)],
        [BOARD_FORMAT, KINDS],
        'a copy the app makes says the current format and the new ids',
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
        cards: kinds.map((type, i) => at(`t${i}`, type, 40 * i, 0, 100, 80, needs(type))),
      });
      const used = async (t: Template) => {
        const had = new Set((await cardsNow()).map(c => c.id));
        await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add').then(() => {}), t);
        await still(page);
        return (await cardsNow()).filter(c => !had.has(c.id)).map(c => c.type);
      };
      assert.deepStrictEqual(
        await used(tpl(undefined, ['swatch', 'audio', 'ink', 'vnote', 'path'])),
        KINDS,
        'a template of format 1 is used as the new kinds',
      );
      assert.deepStrictEqual(
        await used(tpl(9, ['swatch', 'ink', 'path'])),
        ['colour', 'drawing', 'penShape'],
        'and one of format 9',
      );
      const made = await page.evaluate(() =>
        window.__fenmyr.saveAsTemplate('Zq kinds', ['sw', 'au', 'ik', 'vn', 'pt'], { desc: '', mode: 'add' }),
      );
      assert.ok(made, 'a template is saved from the five kinds');
      const kept = ['colour', 'drawing', 'penShape'];
      assert.deepStrictEqual(
        [made.v, made.cards.map(c => rec(c).type).sort()],
        [BOARD_FORMAT, kept],
        'it says the current format and holds the new ids, with the memo and the vault note left out as always',
      );
      const file = rec(JSON.parse(fs.readFileSync(path.join(dir('templates'), `${made.id}.json`), 'utf8')));
      assert.deepStrictEqual(
        [file.v, typesIn(file.cards).sort()],
        [BOARD_FORMAT, kept],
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
    'the export dialog counts a voice memo and a vault note, and leaves a vault note’s words out unless ticked',
    async () => {
      await reload();
      const dialog = await exportRow(page, 'Zq export');
      assert.match(await dialog.what(), /1 voice memo/, 'it says how many voice memos go in the zip');
      assert.deepStrictEqual(dialog.checked, { zxVault: false }, 'and offers the text of vault notes, unticked');
      const out = path.join(l.data, 'Default.fenmyr.zip');
      await dialogsAnswer(app, out, null);
      await dialog.ok();
      await saidSaved(page, 'Zq export');
      await importFromHome(app, page, out, 'Zq export 2');
      const copy = readBoards(l.data).find(b => b.name === 'Zq export 2');
      assert.ok(copy, 'the zip the app made came in as a board');
      const note = byId(rec(copy), 'vn');
      assert.deepStrictEqual(
        [typesIn(copy.cards).slice(0, 5), note.type, !note.excerpt, note.vault, note.unlinked],
        [KINDS, 'vaultNote', true, undefined, true],
        'it holds the new ids, and its vault note has no words and no link to a vault, and says so',
      );
      assert.ok(
        typesIn(copy.cards).every(type => KINDS.includes(String(type))),
        'and so do the cards the checks above added to it: no old id, and no card it cannot read',
      );
    },
  );

  await check(
    'a zip made before this step is imported with the new ids, and the zip the app makes holds them',
    async () => {
      const zipPath = path.join(l.data, 'Old.fenmyr.zip');
      const oldBoard = board('z1', {
        name: 'Zq old',
        cards: oldCards(),
        tray: [at('tsw', 'swatch', 0, 0, 120, 150, { hex: '#112233', label: 'Zqtraycolour' })],
      });
      fs.writeFileSync(zipPath, zipOf(manifestFor(['z1']), { z1: oldBoard }));
      await importFromHome(app, page, zipPath, 'Zq old');
      const came = readBoards(l.data).find(b => b.name === 'Zq old');
      assert.ok(came, 'the zip came in as a board of its own');
      assert.deepStrictEqual(
        [came.v, typesIn(came.cards), typesIn(came.tray)],
        [BOARD_FORMAT, KINDS, ['colour']],
        'a format 1 board in it is saved with the new ids, on the board and in Unsorted',
      );
      assert.ok(!/"type":"(swatch|audio|ink|vnote|path)"/.test(JSON.stringify(came)), 'and no card says an old id');
      assert.strictEqual(
        byId(rec(came), 'vn').vault,
        undefined,
        'a vault note in it has no link to a vault, as the zip never carries one',
      );
      await flush();
    },
  );

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT KINDS STORE OK');
} finally {
  await l.close();
}
