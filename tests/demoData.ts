// The demo project's data, with no app: web/demo/ holds a manifest and a file for each board that this build reads whole,
// with no per-computer part, order key, address of a picture held inside the board, due date or running timer; every Canvas
// card points at a board the manifest lists with that board as its parent; every picture is a small file; `draft` writes
// what is there; Start here maps the project. tests/demoLay.ts holds the helpers the board modules share, tests/demoTake.ts
// the tools that carry the project between the files and the app, and tests/demoLand.ts adds it in the app.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { mediaUsed } from '../src/shared/fenmyrStrip.ts';
import { readManifest } from '../src/shared/fenmyrZip.ts';
import { isRecord, parseBoard } from '../src/shared/model.ts';
import { DEMO, draftFiles, manifestOf, writeDraft } from '../tools/demo/files.ts';
import { checks } from './support/checks.ts';
import { rec } from './support/zipKit.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'demo');
const c = checks();
const text = (dir: string, name: string) => fs.readFileSync(path.join(dir, name), 'utf8');
const json = (dir: string, name: string): unknown => JSON.parse(text(dir, name));
// every key and every string under a value, however deep
const keysIn = (x: unknown): string[] =>
  Array.isArray(x) ? x.flatMap(keysIn) : isRecord(x) ? Object.entries(x).flatMap(([k, v]) => [k, ...keysIn(v)]) : [];
const stringsIn = (x: unknown): string[] =>
  typeof x === 'string'
    ? [x]
    : Array.isArray(x)
      ? x.flatMap(stringsIn)
      : isRecord(x)
        ? Object.values(x).flatMap(stringsIn)
        : [];

// the demo as it ships and the files stood up for the tests, which hold what the one board it ships can't: a board inside
// another, Unsorted and its wires, a picture
const SETS = [DEMO, FIXTURE].map(dir => {
  const listed = readManifest(json(dir, 'manifest.json'));
  assert.ok(listed.ok, `${dir}: the manifest reads`);
  const { value: manifest } = listed;
  return { dir, manifest, files: manifest.boards.map(id => ({ id, raw: json(dir, `boards/${id}.json`) })) };
});
const each = (run: (set: (typeof SETS)[number]) => void) => {
  for (const set of SETS) run(set);
};

await c.check('the manifest is one project with one folder, and lists its boards', () =>
  each(({ dir, manifest }) => {
    assert.strictEqual(manifest.root.kind, 'project');
    assert.deepStrictEqual(
      manifest.projects.map(p => p.name),
      ['Demo project'],
    );
    assert.deepStrictEqual(
      manifest.folders.map(f => [f.name, f.project, f.parent]),
      [['Boards', manifest.root.id, null]],
    );
    if (dir === DEMO) assert.strictEqual(manifest.boards[0], 'start-here', 'Start here is the first board');
    assert.strictEqual(new Set(manifest.boards).size, manifest.boards.length, 'no board twice');
  }),
);

await c.check('every board it lists is a file this build reads whole, as it is stored', () =>
  each(({ manifest, files }) => {
    for (const { id, raw } of files) {
      assert.ok(isRecord(raw), `${id} is a board file`);
      const board = parseBoard(raw);
      assert.ok(board, `${id} reads`);
      const count = (list: unknown) => (Array.isArray(list) ? list.length : 0);
      assert.strictEqual(board.cards?.length ?? 0, count(raw.cards), `${id}: parseBoard keeps every card`);
      assert.strictEqual(board.tray?.length ?? 0, count(raw.tray), `${id}: and every card in Unsorted`);
      const odd = [...(board.cards ?? []), ...(board.tray ?? [])].filter(x => x.type === 'unknown').map(x => x.id);
      assert.deepStrictEqual(odd, [], `${id}: this build reads every card`);
      assert.strictEqual(raw.v, BOARD_FORMAT, `${id} is in the board format of this build`);
      assert.strictEqual(raw.id, id, `${id}'s file holds its own id`);
      assert.strictEqual(raw.folder, manifest.folders[0]?.id, `${id} is in the folder`);
      const ids = [raw.cards, raw.tray].flatMap(list => (Array.isArray(list) ? list.map(x => rec(x).id) : []));
      assert.strictEqual(new Set(ids).size, ids.length, `${id}: no card id twice`);
    }
  }),
);

await c.check(
  'nothing of this computer, no order key, no id the landing keeps, no due date and no running timer is in a board file',
  () =>
    each(({ files }) => {
      for (const { id, raw } of files) {
        for (const key of ['view', 'chat', 'chats', 'chatDraft', 'vaultAccess'])
          assert.ok(!isRecord(raw) || !(key in raw), `${id} holds ${key}`);
        const keys = keysIn(raw);
        for (const key of ['ord', 'kidOrd', 'colIds', 'colOrd'])
          assert.ok(!keys.includes(key), `${id} holds the order key ${key}, which the first save sets`);
        assert.ok(!keys.includes('due'), `${id} holds a due date`);
        // a checklist item's id and a card's tie are not renewed as the demo lands, so a fixed one would be shared by two adds
        assert.ok(!keys.includes('tie'), `${id} holds a tie`);
        const cards = isRecord(raw) && Array.isArray(raw.cards) ? raw.cards : [];
        for (const card of cards) {
          const items = isRecord(card) && Array.isArray(card.items) ? card.items : [];
          assert.ok(!items.some(i => isRecord(i) && 'id' in i), `${id} holds a checklist item with an id`);
        }
        assert.deepStrictEqual(
          keys.filter(k => /timer/i.test(k)),
          [],
          `${id} holds a timer`,
        );
      }
    }),
);

await c.check('every Canvas card points at a board of the manifest that has the card’s board as its parent', () =>
  each(({ manifest, files }) => {
    for (const { id, raw } of files) {
      const cards = isRecord(raw) && Array.isArray(raw.cards) ? raw.cards.map(rec) : [];
      for (const card of cards.filter(x => x.type === 'canvas')) {
        const kid = files.find(f => f.id === card.board);
        assert.ok(
          kid,
          `${id}: the Canvas card ${String(card.id)} points at ${String(card.board)}, no board of the manifest`,
        );
        assert.strictEqual(rec(kid.raw).parent, id, `${String(card.board)} is inside ${id}`);
      }
      const parent = isRecord(raw) ? raw.parent : undefined;
      if (typeof parent === 'string')
        assert.ok(
          manifest.boards.indexOf(parent) >= 0 && manifest.boards.indexOf(parent) < manifest.boards.indexOf(id),
          `${id} is listed after ${parent}`,
        );
    }
  }),
);

await c.check(
  'every picture named is a file under 150 KB, none is held as data:, and the manifest names those boards use',
  () =>
    each(({ dir, manifest, files }) => {
      for (const name of manifest.media) {
        const file = path.join(dir, 'media', name);
        assert.ok(fs.existsSync(file), `${name} is a file in ${file}`);
        assert.ok(fs.statSync(file).size <= 150 * 1024, `${name} is over 150 KB`);
      }
      const used = mediaUsed(files.map(f => rec(f.raw)));
      assert.deepStrictEqual([...manifest.media].sort(), used.sort(), 'the manifest names the pictures the boards use');
      for (const { id, raw } of files)
        assert.deepStrictEqual(
          stringsIn(raw).filter(s => s.startsWith('data:')),
          [],
          `${id} holds a data: address`,
        );
    }),
);

await c.check('draft writes the files that are there', () => {
  const draft = draftFiles();
  for (const [name, written] of Object.entries(draft))
    assert.strictEqual(text(DEMO, name), written, `${name} is as draft writes it`);
  assert.deepStrictEqual(
    fs.readdirSync(path.join(DEMO, 'boards')).sort(),
    Object.keys(draft)
      .filter(n => n.startsWith('boards/'))
      .map(n => n.slice(7))
      .sort(),
    'and no other board file',
  );
});

await c.check('Start here maps the project: five questions in order, and no wire', () => {
  const start = parseBoard(json(DEMO, 'boards/start-here.json'));
  assert.ok(start);
  const notes = (start.cards ?? []).filter(x => x.type === 'note');
  const map = notes.filter(n => n.color !== 'white' && !n.myra);
  assert.deepStrictEqual(
    map.map(n => [n.title, n.color]),
    [
      ['Grow an idea', 'mint'],
      ['Colours', 'mint'],
      ['Booking flow', 'sky'],
      ['Booking screen', 'sky'],
      ['The feeling of the ripe week', 'sky'],
    ],
    'each board by name, its colour, in the order to read them',
  );
  const tops = map.map(n => n.y);
  assert.deepStrictEqual(
    tops,
    [...tops].sort((a, b) => a - b),
    'in a column, top to bottom',
  );
  assert.deepStrictEqual(start.wires ?? [], [], 'no wires');
  const howTo = notes.filter(n => n.myra);
  assert.deepStrictEqual(
    howTo.map(n => [n.title, n.color]),
    [['Myra’s how-to', 'butter']],
  );
  for (const n of notes.filter(n => !n.myra && !map.includes(n)))
    assert.ok(n.tags?.includes('ignore'), `“${String(n.body).slice(0, 30)}…” explains, so it is tagged #ignore`);
  for (const n of [...howTo, ...map])
    assert.ok(!n.tags?.includes('ignore'), `${String(n.title)} is not tagged #ignore`);
  assert.deepStrictEqual(
    map.slice(2, 4).map(n => (n.body ?? '').split('\n\n').pop()),
    ['*Inside it: How process prototypes work.*', '*Inside it: How screen prototypes work.*'],
    'the two briefs with a board inside say which',
  );
  const stamp = (start.cards ?? []).find(x => x.type === 'stamp');
  assert.deepStrictEqual([stamp?.src, stamp?.mv], ['stamps/myra-love.png', 'pulse'], 'her stamp, an app asset');
  assert.ok(fs.existsSync(path.join(ROOT, 'web', 'stamps', 'myra-love.png')), 'which is a file the app has');
  const label = (start.cards ?? []).flatMap(x => (x.type === 'bigTitle' && x.text !== 'Start here' ? [x] : []))[0];
  assert.deepStrictEqual([label?.text, label?.font], ['Three ways to start a prototype', 'Shantell Sans']);
  const right = Math.max(...map.slice(2).map(n => n.x + n.w));
  assert.ok(label && label.x > right, 'beside the three briefs');
});

await c.check(
  'writeDraft writes the draft into a folder, takes out a board file it no longer has, and leaves the pictures',
  () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-demo-draft-'));
    fs.mkdirSync(path.join(dir, 'boards'));
    fs.mkdirSync(path.join(dir, 'media'));
    fs.writeFileSync(path.join(dir, 'boards', 'old.json'), '{}');
    fs.writeFileSync(path.join(dir, 'media', 'keep.png'), 'x');
    const wrote = writeDraft(dir);
    assert.deepStrictEqual(wrote.sort(), Object.keys(draftFiles()).sort());
    for (const [name, written] of Object.entries(draftFiles())) assert.strictEqual(text(dir, name), written, name);
    assert.ok(!fs.existsSync(path.join(dir, 'boards', 'old.json')), 'the stale board is gone');
    assert.ok(fs.existsSync(path.join(dir, 'media', 'keep.png')), 'the picture is left');
    fs.rmSync(dir, { recursive: true, force: true });
  },
);

await c.check('the manifest of some boards lists them in order, with the pictures they use once, sorted', () => {
  const image = (id: string, name: string) => ({ id, type: 'image', src: `fenmyrmedia://media/${name}` });
  const made = manifestOf([
    { id: 'b', cards: [image('1', 'z.png'), image('2', 'a.png')] },
    { id: 'a', cards: [image('3', 'a.png')] },
  ]);
  assert.deepStrictEqual(
    [made.boards, made.media],
    [
      ['b', 'a'],
      ['a.png', 'z.png'],
    ],
  );
});

c.done();
