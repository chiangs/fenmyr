// A project that lets go of its repo (#518) gets its boards back in Fenmyr's folder, whole, with this computer's part of
// each and the pictures they name, and they leave the repo: its fenmyr/ folder goes, the prototypes' code stays. A board
// another computer put there, which this one hasn't read in, stays with what it needs. A failure part-way loses nothing:
// before the library is written the project stays linked, after it a board is in two places. The host's own files, no
// window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyText } from '../src/shared/boardCopy.ts';
import { checks } from './support/checks.ts';
import { refusing } from './support/refusing.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-unlink-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
const storage = await import('../src/host/storage.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo');
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });

const library = (linked: boolean) =>
  storage.saveFolders({
    projects: [{ id: 'p', name: 'P', ...(linked ? { repo: { path: repo } } : {}) }],
    folders: [
      { id: 'f', name: 'F', project: 'p' },
      { id: 'ns', name: 'Not synced', project: 'p', kind: 'notSynced' },
    ],
    order: {},
  });
const linkedNow = () =>
  JSON.parse(fs.readFileSync(P.foldersFile, 'utf8')).projects.some((p: { repo?: unknown }) => p.repo);
const inRepo = (rel: string) => path.join(repo, 'fenmyr', rel);
const url = (name: string) => `fenmyrmedia://media/${name}`;
const image = (id: string, name: string) => ({ id, type: 'image', x: 0, y: 0, w: 10, h: 10, src: url(name) });
const plan = {
  id: 'plan',
  v: 12,
  name: 'Plan',
  folder: 'f',
  chat: [{ who: 'me', text: 'mine' }],
  cards: [image('i', 'a.png'), image('j', 'big.png')],
  wires: [],
};
const inner = { id: 'inner', v: 12, name: 'Inner', parent: 'plan', cards: [], wires: [] };
const mine = { id: 'mine', v: 12, name: 'Mine', folder: 'ns', cards: [], wires: [] };
// every file of that name under the data folder and the repo, git's own store left out
const everywhere = (name: string) =>
  fs
    .readdirSync(work, { recursive: true, encoding: 'utf8' })
    .filter(f => path.basename(f) === name && !f.split(path.sep).includes('.git'))
    .map(f => path.relative(work, path.join(work, f)))
    .sort();

// A linked project with a board, a canvas inside it and a board in Not synced; its pictures in the repo, one too big
// for it with the note in its place, one nothing names, and a prototype's code.
function linkedProject() {
  library(true);
  fs.writeFileSync(path.join(P.mediaDir, 'a.png'), 'a');
  // sparse, so over the repo's limit without filling the disk
  fs.closeSync(fs.openSync(path.join(P.mediaDir, 'big.png'), 'w'));
  fs.truncateSync(path.join(P.mediaDir, 'big.png'), 26 * 1024 * 1024);
  storage.save(plan);
  storage.save(inner);
  storage.save(mine);
  fs.writeFileSync(inRepo('media/old.png'), 'old');
  fs.mkdirSync(path.join(repo, 'prototypes', 'shop'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'prototypes', 'shop', 'index.html'), '<p>shop</p>\n');
  storage.settle();
  for (const f of [
    'boards/plan.json',
    'boards/inner.json',
    'project.json',
    '.gitattributes',
    'media/a.png',
    'media/big.png.too-big',
  ])
    assert.ok(fs.existsSync(inRepo(f)), `${f} is in the repo before`);
}
const clean = () => {
  library(false);
  for (const d of [P.boardsDir, P.mediaDir, P.hereDir]) fs.rmSync(d, { recursive: true, force: true });
  for (const d of [P.boardsDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });
  fs.rmSync(path.join(repo, 'fenmyr'), { recursive: true, force: true });
};

const c = checks({ after: clean });

await c.check('the boards come back whole, and the repo keeps only the prototypes’ code', () => {
  linkedProject();
  library(false);
  assert.deepStrictEqual(storage.load('plan'), plan);
  assert.deepStrictEqual(storage.load('inner'), inner);
  assert.deepStrictEqual(storage.load('mine'), mine);
  for (const id of ['plan', 'inner', 'mine'])
    assert.deepStrictEqual(everywhere(`${id}.json`), [`data/fenmyr/boards/${id}.json`]);
  assert.ok(!fs.existsSync(path.join(repo, 'fenmyr')), 'fenmyr/ is gone from the repo');
  assert.strictEqual(fs.readFileSync(path.join(repo, 'prototypes', 'shop', 'index.html'), 'utf8'), '<p>shop</p>\n');
  for (const name of ['a.png', 'big.png', 'old.png'])
    assert.deepStrictEqual(everywhere(name), [`data/fenmyr/media/${name}`]);
  assert.deepStrictEqual(everywhere('big.png.too-big'), []);
});

await c.check('a board another computer put in the repo stays, with its picture and the project file', () => {
  linkedProject();
  const theirs = { id: 'theirs', v: 12, name: 'Theirs', folder: 'elsewhere', cards: [image('t', 'b.png')], wires: [] };
  fs.writeFileSync(inRepo('boards/theirs.json'), copyText(theirs));
  fs.writeFileSync(inRepo('media/b.png'), 'b');
  library(false);
  assert.deepStrictEqual(everywhere('plan.json'), ['data/fenmyr/boards/plan.json']);
  assert.deepStrictEqual(everywhere('theirs.json'), ['repo/fenmyr/boards/theirs.json']);
  assert.deepStrictEqual(everywhere('b.png'), ['repo/fenmyr/media/b.png']);
  assert.ok(fs.existsSync(inRepo('project.json')) && fs.existsSync(inRepo('.gitattributes')));
  assert.deepStrictEqual(everywhere('a.png'), ['data/fenmyr/media/a.png']);
});

await c.check('when Fenmyr’s folder can’t be written, the project stays linked and nothing moves', () => {
  linkedProject();
  const before = fs.readFileSync(inRepo('boards/plan.json'), 'utf8');
  assert.throws(
    () => refusing(P.boardsDir, () => library(false)),
    /couldn’t move this project’s boards back to its own folder, so the project is still linked/,
  );
  assert.ok(linkedNow(), 'the library still links the repo');
  assert.strictEqual(fs.readFileSync(inRepo('boards/plan.json'), 'utf8'), before);
  assert.deepStrictEqual(storage.load('plan'), plan, 'this computer’s part is still beside it');
  assert.deepStrictEqual(everywhere('plan.json'), ['data/fenmyr/here/plan.json', 'repo/fenmyr/boards/plan.json']);
  // a board that can't be written takes back the boards and pictures written before it
  assert.throws(() => refusing(path.join(P.boardsDir, 'plan.json'), () => library(false)));
  assert.ok(linkedNow());
  assert.deepStrictEqual(everywhere('inner.json'), ['data/fenmyr/here/inner.json', 'repo/fenmyr/boards/inner.json']);
  assert.deepStrictEqual(everywhere('a.png'), ['repo/fenmyr/media/a.png']);
});

await c.check('when the repo can’t be cleared, each board is in both places and opens from Fenmyr’s folder', () => {
  linkedProject();
  refusing(path.join(repo, 'fenmyr'), () => library(false));
  assert.ok(!linkedNow(), 'the library let go of the repo');
  assert.deepStrictEqual(everywhere('plan.json'), ['data/fenmyr/boards/plan.json', 'repo/fenmyr/boards/plan.json']);
  assert.deepStrictEqual(storage.load('plan'), plan);
  assert.deepStrictEqual(everywhere('a.png'), ['data/fenmyr/media/a.png', 'repo/fenmyr/media/a.png']);
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
