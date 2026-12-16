// The copies a project keeps in its repo follow the boards (#518): every board of a linked project but those in its Not
// synced folder is written, with its inner boards and pictures; a save updates a copy a moment later and an unchanged
// one is left alone; moving into Not synced, at any depth, and deleting take a copy out and say why; a missing repo
// folder is left alone. The host's own files, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-copies-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
const storage = await import('../src/host/storage.ts');
const { boardChanged, flushCopies, libraryChanged } = await import('../src/host/repoCopies.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo');
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
fs.mkdirSync(P.boardsDir, { recursive: true });
fs.mkdirSync(P.mediaDir, { recursive: true });
fs.writeFileSync(path.join(P.mediaDir, 'abc.png'), 'picture');

const inRepo = (rel: string) => path.join(repo, rel);
const has = (rel: string) => fs.existsSync(inRepo(rel));
const read = (rel: string) => JSON.parse(fs.readFileSync(inRepo(rel), 'utf8'));
const project = (repoPath = repo) => ({
  projects: [{ id: 'p', name: 'P', repo: { path: repoPath } }],
  folders: [
    { id: 'f', name: 'F', project: 'p' },
    { id: 'ns', name: 'Not synced', project: 'p', kind: 'notSynced' },
    { id: 'h', name: 'H', project: 'p', parent: 'ns' },
  ],
  order: { f: ['b1'], ns: ['b2'] },
});
const library = (repoPath?: string) => {
  storage.saveFolders(project(repoPath));
  libraryChanged();
  flushCopies();
};
const board = (id: string, more: Record<string, unknown>) => {
  storage.save({ id, v: 12, name: id, cards: [], wires: [], tray: [], chat: [{ text: 'mine' }], ...more });
  boardChanged(id);
};
const picture = { id: 'i', type: 'image', x: 0, y: 0, w: 1, h: 1, src: 'fenmyrmedia://media/abc.png' };

const c = checks();
await c.check('boards in Not synced, or in a folder inside it, stay out of the repo', () => {
  library();
  board('b1', { folder: 'ns', cards: [picture] });
  board('c1', { parent: 'b1', folder: 'f' });
  board('b2', { folder: 'h' });
  flushCopies();
  assert(!has('fenmyr'), 'no fenmyr folder');
});
await c.check('a board moved out of Not synced is written, with the boards inside it and their pictures', () => {
  board('b1', { folder: 'f', cards: [picture] });
  flushCopies();
  assert.deepStrictEqual(fs.readdirSync(inRepo('fenmyr/boards')).sort(), ['b1.json', 'c1.json']);
  assert.strictEqual(fs.readFileSync(inRepo('fenmyr/media/abc.png'), 'utf8'), 'picture');
  assert(!('chat' in read('fenmyr/boards/b1.json')), 'without this computer’s part');
  assert.deepStrictEqual(
    read('fenmyr/project.json').folders.map((f: { id: string }) => f.id),
    ['f'],
    'Not synced and what it holds are this computer’s',
  );
  assert.deepStrictEqual(read('fenmyr/project.json').order, { f: ['b1'] });
});
await c.check('a save reaches the copy a moment later, and a save that changes nothing writes nothing', () => {
  board('b1', { folder: 'f', name: 'Renamed', cards: [picture] });
  assert.strictEqual(read('fenmyr/boards/b1.json').name, 'b1', 'not yet');
  flushCopies();
  assert.strictEqual(read('fenmyr/boards/b1.json').name, 'Renamed');
  const at = fs.statSync(inRepo('fenmyr/boards/b1.json')).mtimeMs;
  board('b1', { folder: 'f', name: 'Renamed', cards: [picture] });
  flushCopies();
  assert.strictEqual(fs.statSync(inRepo('fenmyr/boards/b1.json')).mtimeMs, at);
});
await c.check('a board moved into Not synced takes the boards inside it and its pictures, and says so', () => {
  board('b1', { folder: 'ns', name: 'Renamed', cards: [picture] });
  flushCopies();
  assert(!has('fenmyr/boards/b1.json') && !has('fenmyr/boards/c1.json'));
  assert(!has('fenmyr/media/abc.png'), 'no copy holds the picture now');
  assert.deepStrictEqual(read('fenmyr/project.json').gone, { b1: 'notSynced', c1: 'notSynced' });
});
await c.check('back in, it is no longer gone', () => {
  board('b1', { folder: 'f', name: 'Renamed', cards: [picture] });
  flushCopies();
  assert(has('fenmyr/boards/b1.json') && has('fenmyr/boards/c1.json'));
  assert.deepStrictEqual(read('fenmyr/project.json').gone, {});
});
await c.check('a deleted board’s copy leaves as deleted', () => {
  storage.remove('c1');
  boardChanged('c1');
  flushCopies();
  assert(!has('fenmyr/boards/c1.json'));
  assert.deepStrictEqual(read('fenmyr/project.json').gone, { c1: 'deleted' });
});
await c.check('a board moved into a folder inside Not synced leaves as well', () => {
  board('b1', { folder: 'h', name: 'Renamed', cards: [picture] });
  flushCopies();
  assert.deepStrictEqual(fs.readdirSync(inRepo('fenmyr/boards')), []);
  assert.deepStrictEqual(read('fenmyr/project.json').gone, { b1: 'notSynced', c1: 'deleted' });
});
await c.check('a board not opened since pictures became files has them as files in the repo', () => {
  library();
  const old = `data:image/png;base64,${Buffer.from('an old picture').toString('base64')}`;
  fs.writeFileSync(
    path.join(P.boardsDir, 'old.json'),
    JSON.stringify({ id: 'old', v: 4, name: 'Old', folder: 'f', cards: [{ ...picture, src: old }], wires: [] }),
  );
  boardChanged('old');
  flushCopies();
  const text = fs.readFileSync(inRepo('fenmyr/boards/old.json'), 'utf8'),
    name = /fenmyrmedia:\/\/media\/([^"]+)/.exec(text)?.[1] ?? '';
  assert(!text.includes('data:image'), 'no picture inside the copy');
  assert.strictEqual(fs.readFileSync(inRepo(`fenmyr/media/${name}`), 'utf8'), 'an old picture');
});
await c.check('a repo folder that is gone is left alone, and nothing throws', () => {
  const gone = path.join(work, 'moved-away');
  assert.doesNotThrow(() => library(gone));
  assert(!fs.existsSync(gone));
});
c.done();
fs.rmSync(work, { recursive: true, force: true });
