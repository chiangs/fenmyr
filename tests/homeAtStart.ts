// The first start of a build where a linked project's boards live in its repo (#518) moves the boards of projects linked
// before it: one from 1.1.0-beta.4, with every board in Fenmyr's folder and its pictures inside the JSON, and one from the
// builds with folder ticks, whose repo already holds a copy of each ticked board and its pictures. Every board ends at
// its home once, with its own pictures byte for byte, the newer board winning over an older copy; a second start changes
// nothing; and a project whose repo folder is missing is left as it was until the folder is back. Each start is a fresh
// process running what the app runs before its window opens, on real files, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gitPath } from '../src/host/inside.ts';
import { copyText } from '../src/shared/boardCopy.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-start-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
const data = path.join(work, 'data', 'fenmyr'),
  boards = path.join(data, 'boards'),
  media = path.join(data, 'media'),
  here = path.join(data, 'here');
const beta = path.join(work, 'beta-repo'),
  ticked = path.join(work, 'ticked-repo'),
  away = path.join(work, 'away-repo');
for (const d of [boards, media, path.join(data, 'templates')]) fs.mkdirSync(d, { recursive: true });
for (const r of [beta, ticked]) execFileSync('git', ['init', '-q', '-b', 'main', r]);

type Item = Record<string, unknown>;
const sha = (bytes: Buffer | string) => crypto.createHash('sha256').update(bytes).digest('hex');
const url = (name: string) => `fenmyrmedia://media/${name}`;
const card = (id: string, more: Item = {}) => ({ id, type: 'note', x: 0, y: 0, w: 10, h: 10, ...more });
const image = (id: string, src: string) => card(id, { type: 'image', src });
const write = (file: string, text: string | Buffer) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const board = (id: string, folder: string | null, more: Item = {}): Item => ({
  id,
  v: 12,
  name: id,
  folder,
  updated: 1,
  cards: [card(`${id}-n`, { body: `words of ${id}` })],
  wires: [],
  ...more,
});
const putBoard = (b: Item) => write(path.join(boards, `${b.id}.json`), JSON.stringify(b));

// 1.1.0-beta.4: linked with a prototyping folder, no ticks and no Not synced; pictures inside the board
const inlineBytes = Buffer.from('a picture kept inside its board'),
  inline = `data:image/png;base64,${inlineBytes.toString('base64')}`,
  inlineName = `${sha(inlineBytes)}.png`;
putBoard(board('b-idea', 'b-ideas', { cards: [image('i', inline)], view: { x: 3, y: 4, zoom: 2 } }));
putBoard(board('b-inner', null, { parent: 'b-idea' }));
putBoard(board('b-proto', 'b-proto-folder', { proto: { name: 'shop' } }));
write(path.join(beta, 'prototypes', 'shop', 'App.tsx'), 'export default () => null;\n');

// the builds with folder ticks: a ticked folder's boards copied into fenmyr/, the copy a little behind the board
const tickedBytes = Buffer.from('a picture a ticked board holds'),
  tickedPic = `${sha(tickedBytes)}.png`,
  sharedBytes = Buffer.from('a picture a board outside the repo holds too'),
  sharedPic = `${sha(sharedBytes)}.png`;
write(path.join(media, tickedPic), tickedBytes);
write(path.join(media, sharedPic), sharedBytes);
const tickedNow = board('t-kept', 't-kept-folder', {
  name: 'Kept, renamed since its copy',
  chat: [{ who: 'me', text: 'this computer’s' }],
  cards: [image('p', url(tickedPic)), image('s', url(sharedPic))],
});
putBoard(tickedNow);
write(
  path.join(ticked, 'fenmyr', 'boards', 't-kept.json'),
  copyText({ ...tickedNow, name: 'Kept', chat: undefined, updated: 0 }),
);
for (const [name, bytes] of [
  [tickedPic, tickedBytes],
  [sharedPic, sharedBytes],
] as const)
  write(path.join(ticked, 'fenmyr', 'media', name), bytes);
putBoard(board('t-plain', 't-plain-folder'));
putBoard(board('t-sub', 't-sub-folder'));
write(
  path.join(ticked, 'fenmyr', 'project.json'),
  `${JSON.stringify({ v: 1, folders: [], order: {}, gone: { 't-was': 'unticked' } }, null, 2)}\n`,
);

// a repo folder that isn't on this computer just now, and boards of no project
putBoard(board('a-board', 'a-folder'));
putBoard(board('loose', null, { cards: [image('s', url(sharedPic))] }));

write(
  path.join(data, 'folders.json'),
  JSON.stringify({
    projects: [
      { id: 'pb', name: 'Beta', repo: { path: beta } },
      { id: 'pt', name: 'Ticked', repo: { path: ticked } },
      { id: 'pa', name: 'Away', repo: { path: away } },
    ],
    folders: [
      { id: 'b-ideas', name: 'Ideas', project: 'pb' },
      { id: 'b-proto-folder', name: 'Prototypes', project: 'pb', kind: 'prototyping' },
      { id: 't-kept-folder', name: 'Kept', project: 'pt', repo: true },
      { id: 't-plain-folder', name: 'Plain', project: 'pt' },
      { id: 't-sub-folder', name: 'Unticked inside', project: 'pt', parent: 't-kept-folder', repo: false },
      { id: 'a-folder', name: 'Away', project: 'pa' },
    ],
    order: {},
  }),
);

// each start in a process of its own, as the app runs it before its window opens
const storageAt = path.resolve(import.meta.dirname, '../src/host/storage.ts');
const start = () =>
  execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `(await import(${JSON.stringify(pathToFileURL(storageAt).href)})).settle();`],
    { env: process.env, stdio: 'inherit' },
  );

// every file under the work folder but git's own store, Fenmyr's log and the originals kept for 30 days, by its bytes
const files = () =>
  Object.fromEntries(
    fs
      .readdirSync(work, { recursive: true, withFileTypes: true })
      .filter(e => e.isFile())
      .map(e => gitPath(work, path.join(e.parentPath, e.name)))
      .filter(f => !f.split('/').includes('.git') && !/^data\/fenmyr\/(logs|originals)\//.test(f))
      .sort()
      .map(f => [f, sha(fs.readFileSync(path.join(work, f)))]),
  );
const named = (name: string) =>
  Object.keys(files())
    .filter(f => path.basename(f) === name)
    .map(f => path.join(work, f));
const repoBoard = (root: string, id: string) => path.join(root, 'fenmyr', 'boards', `${id}.json`);
const inMedia = (root: string, name: string) => path.join(root, 'fenmyr', 'media', name);
const own = (id: string) => path.join(boards, `${id}.json`);
const herePart = (id: string) => path.join(here, `${id}.json`);
const before = files();

start();
const storage = await import('../src/host/storage.ts');
const c = checks();

await c.check('each board of a project linked in 1.1.0-beta.4 is in its repo once, and every other board stays', () => {
  for (const id of ['b-idea', 'b-inner', 'b-proto'])
    assert.deepStrictEqual(named(`${id}.json`), [herePart(id), repoBoard(beta, id)].sort(), id);
  assert.deepStrictEqual(named('loose.json'), [own('loose')]);
  assert.deepStrictEqual(storage.load('b-idea')?.view, { x: 3, y: 4, zoom: 2 }, 'this computer’s part comes with it');
  assert.ok(
    fs.readdirSync(path.join(data, 'originals', 'boards')).some(f => f.startsWith('b-idea.')),
    'kept as it was',
  );
});

await c.check('a picture that was inside a board is one file in the repo, byte for byte', () => {
  assert.deepStrictEqual(named(inlineName), [inMedia(beta, inlineName)]);
  assert.ok(fs.readFileSync(inMedia(beta, inlineName)).equals(inlineBytes));
  const cards = storage.load('b-idea')?.cards;
  assert.ok(Array.isArray(cards));
  assert.strictEqual(cards.find(x => x.id === 'i')?.src, url(inlineName));
});

await c.check('a ticked board is in its repo once, as the board was and not as its older copy', () => {
  assert.deepStrictEqual(named('t-kept.json'), [herePart('t-kept'), repoBoard(ticked, 't-kept')].sort());
  const now = storage.load('t-kept');
  assert.strictEqual(now?.name, 'Kept, renamed since its copy');
  assert.deepStrictEqual(now?.chat, [{ who: 'me', text: 'this computer’s' }]);
  assert.ok(!('chat' in JSON.parse(fs.readFileSync(repoBoard(ticked, 't-kept'), 'utf8'))), 'its chat stays here');
});

await c.check('the boards of unticked folders join the repo too, since nothing is in Not synced yet', () => {
  for (const id of ['t-plain', 't-sub'])
    assert.deepStrictEqual(named(`${id}.json`), [herePart(id), repoBoard(ticked, id)].sort(), id);
});

await c.check(
  'a copied picture is once in the repo, and in Fenmyr’s folder too only when a board there names it',
  () => {
    assert.deepStrictEqual(named(tickedPic), [inMedia(ticked, tickedPic)]);
    assert.deepStrictEqual(named(sharedPic), [path.join(media, sharedPic), inMedia(ticked, sharedPic)].sort());
    assert.ok(named(tickedPic).every(f => fs.readFileSync(f).equals(tickedBytes)));
    assert.ok(named(sharedPic).every(f => fs.readFileSync(f).equals(sharedBytes)));
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(ticked, 'fenmyr', 'project.json'), 'utf8')).gone, {});
  },
);

await c.check('a project whose repo folder is missing is left as it was', () => {
  assert.ok(!fs.existsSync(away), 'nothing is made where the repo was');
  assert.deepStrictEqual(named('a-board.json'), [own('a-board')]);
  assert.strictEqual(files()['data/fenmyr/boards/a-board.json'], before['data/fenmyr/boards/a-board.json']);
  assert.strictEqual(files()['data/fenmyr/folders.json'], before['data/fenmyr/folders.json'], 'the library too');
});

await c.check('a second start changes nothing', () => {
  const once = files();
  start();
  assert.deepStrictEqual(files(), once);
});

await c.check('once the missing repo folder is back, the next start moves its boards there', () => {
  execFileSync('git', ['init', '-q', '-b', 'main', away]);
  start();
  assert.deepStrictEqual(named('a-board.json'), [herePart('a-board'), repoBoard(away, 'a-board')].sort());
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
