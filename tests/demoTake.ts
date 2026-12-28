// The tools that carry the demo project between web/demo/ and the app, with no app: the zip Home's Import a zip… opens,
// and the project the app exports read back into the files, with the boards keeping their ids by name and the pictures
// their names, and refused when it holds a recording, a video, a picture inside a board or a card this build can't read.
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openZip, readManifest, readZip } from '../src/shared/fenmyrZip.ts';
import { isRecord } from '../src/shared/model.ts';
import { takeDemo, zipDemo } from '../tools/demo/exchange.ts';
import { checks } from './support/checks.ts';
import { rec, withKeys, zipOf } from './support/zipKit.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'demo');
const c = checks();
const json = (dir: string, name: string): unknown => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-demo-take-'));
const keysIn = (x: unknown): string[] =>
  Array.isArray(x) ? x.flatMap(keysIn) : isRecord(x) ? Object.entries(x).flatMap(([k, v]) => [k, ...keysIn(v)]) : [];

// a zip as the app writes one after the project was added and finished by hand: a new id for every board, the folder and
// the project, the pictures named by what is in them, each card with its order key and each board with its view
function exported(into: string, change: (boards: Record<string, Record<string, unknown>>) => void = () => {}) {
  const raw = rec(json(FIXTURE, 'manifest.json')),
    ids = new Map((Array.isArray(raw.boards) ? raw.boards : []).map(String).map((id, i) => [id, `app${i}`] as const)),
    sum = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(FIXTURE, 'media', 'pixel.png')))
      .digest('hex'),
    media = `${sum}.png`,
    swap = (s: string) => s.replaceAll('fenmyrmedia://media/pixel.png', `fenmyrmedia://media/${media}`);
  const boards: Record<string, Record<string, unknown>> = {};
  for (const [id, now] of ids) {
    const was = rec(json(FIXTURE, `boards/${id}.json`));
    const cards = JSON.parse(swap(JSON.stringify(withKeys(was).cards)), (_k, v) =>
      typeof v === 'string' && ids.has(v) ? ids.get(v) : v,
    );
    const parent = typeof was.parent === 'string' ? ids.get(was.parent) : undefined;
    boards[now] = {
      ...withKeys(was),
      id: now,
      cards,
      folder: 'app-folder',
      ...(parent ? { parent } : {}),
      view: { x: 5, y: 9, z: 1 },
      chats: [{ id: 'c1', name: 'Chat', messages: [] }],
      chat: [{ role: 'user', text: 'hello' }],
      chatDraft: { text: 'half a thought' },
      vaultAccess: [{ vault: 'v', folders: [], ai: false, write: false, writeTo: '' }],
      clashes: [{ kind: 'field', at: ['cards', 'x'], take: [], when: 1 }],
    };
  }
  for (const b of Object.values(boards))
    for (const card of Array.isArray(b.cards) ? b.cards : [])
      if (rec(card).type === 'collection')
        Object.assign(card, { kidOrd: { x: 'a0' }, colIds: ['x'], colOrd: { x: 'a0' } });
  change(boards);
  const manifest = {
    ...raw,
    root: { kind: 'project', id: 'app-project' },
    projects: [{ id: 'app-project', name: 'Demo project', color: 'butter' }],
    folders: [{ id: 'app-folder', name: 'Boards', project: 'app-project', parent: null }],
    boards: Object.keys(boards),
    media: [media],
  };
  const zip = path.join(into, 'exported.zip');
  fs.writeFileSync(
    zip,
    zipOf(manifest, boards, { [media]: new Uint8Array(fs.readFileSync(path.join(FIXTURE, 'media', 'pixel.png'))) }),
  );
  return zip;
}
const copy = (from: string, to: string) => fs.cpSync(from, to, { recursive: true });
const tree = (dir: string): string[] =>
  fs
    .readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(f => fs.statSync(path.join(dir, f)).isFile())
    .sort();

await c.check('the zip the tool writes is one the app opens, with the pictures', () => {
  const real = readZip(zipDemo());
  assert.ok(real.ok);
  assert.deepStrictEqual(
    real.value.boards.map(b => b.name),
    [
      'Start here',
      'Grow an idea',
      'Colours',
      'Booking flow',
      'How process prototypes work',
      'Booking screen',
      'How screen prototypes work',
      'The feeling of the ripe week',
    ],
  );
  const bytes = zipDemo(FIXTURE),
    back = readZip(bytes);
  assert.ok(back.ok);
  assert.deepStrictEqual(
    back.value.boards.map(b => b.id),
    ['fx-two', 'fx-one', 'fx-inside', 'fx-three'],
  );
  assert.deepStrictEqual(Object.keys(openZip(bytes, true).media), ['pixel.png']);
});

await c.check(
  'what the app exports comes back as the files, boards keeping their ids by name and pictures their names',
  () => {
    const dir = temp(),
      kept = path.join(dir, 'kept');
    copy(FIXTURE, kept);
    const message = takeDemo(exported(dir), kept);
    assert.match(message, /wrote 4 boards and 0 new pictures/);
    assert.deepStrictEqual(tree(kept), tree(FIXTURE), 'the same files');
    for (const name of tree(kept).filter(f => f.endsWith('.json')))
      assert.deepStrictEqual(json(kept, name), json(FIXTURE, name), `${name} is as it was`);
    fs.rmSync(dir, { recursive: true, force: true });
  },
);

await c.check(
  'a project taken into an empty folder names its boards from their names, and keeps the pictures it brings',
  () => {
    const dir = temp(),
      into = path.join(dir, 'into');
    takeDemo(exported(dir), into);
    const taken = readManifest(json(into, 'manifest.json'));
    assert.ok(taken.ok);
    assert.deepStrictEqual(
      taken.value.boards,
      ['two', 'one', 'inside-one', 'three'],
      'in the order they came, the inside one after its holder',
    );
    const one = rec(json(into, 'boards/one.json')),
      inside = rec(json(into, 'boards/inside-one.json'));
    assert.deepStrictEqual([inside.parent, inside.folder], ['one', taken.value.folders[0]?.id]);
    assert.ok(
      (Array.isArray(one.cards) ? one.cards : []).map(rec).some(x => x.type === 'canvas' && x.board === 'inside-one'),
      'the Canvas card points at its new id',
    );
    assert.deepStrictEqual(taken.value.media.length, 1);
    assert.ok(
      fs.existsSync(path.join(into, 'media', taken.value.media[0] ?? 'none')),
      'the picture is written under the name it came with',
    );
    assert.deepStrictEqual(
      keysIn(one).filter(k => ['ord', 'kidOrd', 'colIds', 'colOrd', 'view'].includes(k)),
      [],
      'no order key or view',
    );
    fs.rmSync(dir, { recursive: true, force: true });
  },
);

await c.check('take refuses what the files must not hold, a line for each', () => {
  const dir = temp(),
    refused = (change: Parameters<typeof exported>[1], like: RegExp) =>
      assert.throws(() => takeDemo(exported(dir, change), path.join(dir, 'out')), like, `refused: ${like}`);
  const first = (b: Record<string, Record<string, unknown>>) => {
    const one = Object.values(b)[0];
    assert.ok(one, 'the export has a board');
    return one;
  };
  const withCard = (b: Record<string, Record<string, unknown>>, card: Record<string, unknown>) => {
    const one = first(b);
    one.cards = [...(Array.isArray(one.cards) ? one.cards : []), { id: 'extra', x: 0, y: 0, w: 10, h: 10, ...card }];
  };
  refused(b => withCard(b, { type: 'voiceMemo', src: 'fenmyrmedia://media/a.webm' }), /recording or a video/);
  refused(b => withCard(b, { type: 'video', src: 'fenmyrmedia://media/a.webm' }), /recording or a video/);
  refused(b => withCard(b, { type: 'image', src: 'data:image/png;base64,AAAA' }), /data: URL/);
  refused(b => withCard(b, { type: 'canvas', board: 'not-here' }), /its board isn't in the zip/);
  refused(b => withCard(b, { type: 'wiggle' }), /can't read it/);
  refused(b => {
    for (const x of Object.values(b)) x.name = 'Same';
  }, /same name/);
  const board = path.join(dir, 'board.zip');
  fs.writeFileSync(
    board,
    zipOf(
      { ...rec(json(FIXTURE, 'manifest.json')), root: { kind: 'board', id: 'fx-two' }, media: [] },
      { 'fx-two': rec(json(FIXTURE, 'boards/fx-two.json')) },
    ),
  );
  assert.throws(() => takeDemo(board, path.join(dir, 'out')), /is the zip of a board/);
  assert.ok(!fs.existsSync(path.join(dir, 'out')), 'nothing is written when a zip is refused');
  fs.rmSync(dir, { recursive: true, force: true });
});

await c.check('a checklist comes back with its items as the words and ticks alone, with no id or order key', () => {
  const dir = temp(),
    into = path.join(dir, 'into');
  takeDemo(
    exported(dir, b => {
      const one = Object.values(b)[0];
      assert.ok(one);
      one.cards = [
        ...(Array.isArray(one.cards) ? one.cards : []),
        {
          id: 'list',
          type: 'checklist',
          x: 0,
          y: 0,
          w: 200,
          h: 100,
          items: [
            { t: 'Buy', done: true, id: 'i1', ord: 'a0' },
            { t: 'Cook', id: 'i2', ord: 'a1' },
          ],
        },
      ];
    }),
    into,
  );
  const lists = readManifest(json(into, 'manifest.json')),
    cards = lists.ok
      ? lists.value.boards.flatMap(id => {
          const list = rec(json(into, `boards/${id}.json`)).cards;
          return Array.isArray(list) ? list : [];
        })
      : [];
  const list = cards.map(rec).find(x => x.type === 'checklist');
  assert.deepStrictEqual(list?.items, [{ t: 'Buy', done: true }, { t: 'Cook' }]);
  fs.rmSync(dir, { recursive: true, force: true });
});

await c.check(
  'boards keep the order the files have, and a new board in the app comes after, inside ones after their holder',
  () => {
    const dir = temp(),
      kept = path.join(dir, 'kept'),
      backwards = (b: Record<string, Record<string, unknown>>) => {
        const entries = Object.entries(b).reverse();
        for (const [id] of entries) delete b[id];
        for (const [id, board] of entries) b[id] = board;
      };
    copy(FIXTURE, kept);
    takeDemo(exported(dir, backwards), kept);
    const there = readManifest(json(kept, 'manifest.json'));
    assert.ok(there.ok);
    assert.deepStrictEqual(
      there.value.boards,
      ['fx-two', 'fx-one', 'fx-inside', 'fx-three'],
      'the order the files had',
    );
    const into = path.join(dir, 'into');
    takeDemo(exported(dir, backwards), into);
    const fresh = readManifest(json(into, 'manifest.json'));
    assert.ok(fresh.ok);
    assert.deepStrictEqual(
      fresh.value.boards,
      ['three', 'one', 'inside-one', 'two'],
      'in the order the app listed them, but the one inside another after the one that holds it',
    );
    fs.rmSync(dir, { recursive: true, force: true });
  },
);

await c.check('a board file the project no longer has is taken out, and a folder of another name is refused', () => {
  const dir = temp(),
    kept = path.join(dir, 'kept');
  copy(FIXTURE, kept);
  fs.writeFileSync(path.join(kept, 'boards', 'old.json'), '{}');
  takeDemo(exported(dir), kept);
  assert.ok(!fs.existsSync(path.join(kept, 'boards', 'old.json')), 'old.json is gone');
  const elsewhere = path.join(dir, 'elsewhere.zip');
  fs.writeFileSync(
    elsewhere,
    zipOf(
      {
        ...rec(json(FIXTURE, 'manifest.json')),
        root: { kind: 'project', id: 'p' },
        projects: [{ id: 'p', name: 'Demo project' }],
        folders: [{ id: 'f', name: 'Other', project: 'p', parent: null }],
        media: [],
      },
      { 'fx-two': { ...rec(json(FIXTURE, 'boards/fx-two.json')), folder: 'f' } },
    ),
  );
  assert.throws(() => takeDemo(elsewhere, path.join(dir, 'out')), /has one folder, Boards/);
  fs.rmSync(dir, { recursive: true, force: true });
});

await c.check('a zip is not made from files that read short: a card with no id is not carried', () => {
  const dir = temp();
  copy(FIXTURE, dir);
  const file = path.join(dir, 'boards', 'fx-two.json'),
    board = rec(json(dir, 'boards/fx-two.json'));
  fs.writeFileSync(
    file,
    JSON.stringify({
      ...board,
      cards: [...(Array.isArray(board.cards) ? board.cards : []), { type: 'note', x: 0, y: 0, w: 10, h: 10 }],
    }),
  );
  assert.throws(() => zipDemo(dir), /readZip kept/);
  fs.rmSync(dir, { recursive: true, force: true });
});

c.done();
