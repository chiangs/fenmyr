// While git runs in a linked repo with its boards set aside (#518), nothing else of Fenmyr's touches that repo's folder:
// a folder change that moves boards, the project file and both picture sweeps wait until the boards are back, then run.
// A board read meanwhile is the one set aside or saved since, not git's. A folder kept beside because its boards couldn't
// all be put back is reported with its repo. On real git, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-waits-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
const storage = await import('../src/host/storage.ts');
const { hold, keptBeside, putBack } = await import('../src/host/aside.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo');
for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
// F sits at the project's top, or inside Not synced
const library = (inside: string | null) => ({
  projects: [{ id: 'p', name: 'P', repo: { path: repo } }],
  folders: [
    { id: 'ns', name: 'Not synced', project: 'p', kind: 'notSynced' },
    { id: 'f', name: 'F', project: 'p', parent: inside },
  ],
  order: { f: ['b'] },
});
const picture = 'a'.repeat(64);
const board = (name: string) => ({
  id: 'b',
  v: 12,
  name,
  folder: 'f',
  cards: [{ id: 'i', type: 'image', x: 0, y: 0, w: 10, h: 10, ord: 'a1', src: `fenmyrmedia://media/${picture}.png` }],
  wires: [],
  tray: [],
});
const inRepo = path.join(repo, 'fenmyr/boards/b.json'),
  inFenmyr = path.join(P.boardsDir, 'b.json'),
  project = path.join(repo, 'fenmyr/project.json'),
  repoPicture = path.join(repo, 'fenmyr/media', `${picture}.png`),
  stray = path.join(repo, 'fenmyr/media', `${'b'.repeat(64)}.png`),
  unused = path.join(P.mediaDir, `${'c'.repeat(64)}.png`);
const old = (f: string) => {
  const t = new Date(Date.now() - 5 * 86400 * 1000);
  fs.utimesSync(f, t, t);
};

storage.saveFolders(library(null));
fs.writeFileSync(path.join(P.mediaDir, `${picture}.png`), 'a picture');
storage.save(board('Plan'));
const held = ['fenmyr/boards/b.json', 'fenmyr/project.json'];

const c = checks();

await c.check('while a repo’s boards are aside, a folder change, the project file and the sweeps wait', () => {
  assert.ok(fs.existsSync(inRepo) && fs.existsSync(repoPicture), 'the board and its picture are in the repo');
  const projectWas = fs.readFileSync(project, 'utf8');
  fs.writeFileSync(stray, 'named by no board');
  fs.writeFileSync(unused, 'named by nothing');
  old(unused);
  hold(repo, held, []);
  // its folder goes into Not synced, which would take the board's file out of the repo
  storage.saveFolders(library('ns'));
  storage.sweepMedia([]);
  assert.ok(fs.existsSync(inRepo) && !fs.existsSync(inFenmyr), 'the board’s file stays where git can see it');
  assert.strictEqual(fs.readFileSync(project, 'utf8'), projectWas, 'the project file isn’t written');
  assert.ok(fs.existsSync(stray), 'the repo’s pictures aren’t swept');
  assert.ok(fs.existsSync(unused), 'Fenmyr’s pictures aren’t swept');
});

await c.check('a board read while its repo is aside is what was set aside or saved since, not git’s', () => {
  fs.writeFileSync(inRepo, JSON.stringify(board('As git has it')));
  assert.strictEqual(storage.load('b')?.name, 'Plan', 'the board as it was set aside');
  storage.save(board('Saved while git ran'));
  assert.strictEqual(storage.load('b')?.name, 'Saved while git ran', 'the last save that waited');
});

await c.check('once the boards are back, what waited runs', () => {
  storage.putBackAside(repo);
  assert.ok(!fs.existsSync(inRepo) && fs.existsSync(inFenmyr), 'the board moved into Not synced’s home');
  assert.strictEqual(storage.load('b')?.name, 'Saved while git ran');
  assert.ok(!fs.existsSync(unused), 'the sweep ran');
  assert.ok(!fs.existsSync(stray), 'the repo’s sweep ran');
  assert.ok(fs.existsSync(path.join(P.mediaDir, `${picture}.png`)), 'the board’s picture came back with it');
});

await c.check('a board also left in a repo whose boards are aside is removed only once they are back', () => {
  storage.saveFolders(library(null));
  storage.save({ ...board('Twin'), id: 'twin' });
  const there = path.join(repo, 'fenmyr/boards/twin.json'),
    here = path.join(P.boardsDir, 'twin.json');
  // in Fenmyr's folder too, as a move that stopped part-way leaves it
  fs.copyFileSync(there, here);
  storage.forget();
  storage.list();
  hold(repo, ['fenmyr/boards/twin.json'], []);
  storage.remove('twin');
  assert.ok(fs.existsSync(there), 'nothing is taken from the repo while git runs');
  storage.putBackAside(repo);
  assert.ok(!fs.existsSync(there) && !fs.existsSync(here), 'removed from both once it is back');
});

await c.check('a folder kept beside is reported with its repo', () => {
  storage.saveFolders(library(null));
  storage.save(board('Plan'));
  hold(repo, held, []);
  // a held file that can't go back, here because its place is now a folder
  fs.rmSync(inRepo);
  fs.mkdirSync(path.join(inRepo, 'x'), { recursive: true });
  putBack(repo, () => {});
  const kept = keptBeside([repo]);
  assert.strictEqual(kept.length, 1);
  assert.strictEqual(kept[0]?.root, repo);
  assert.ok(fs.existsSync(path.join(kept[0]?.path ?? '', '0')), 'the folder holds the board');
  assert.deepStrictEqual(
    keptBeside([]).map(k => k.root),
    [repo],
    'its list names the repo too',
  );
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
