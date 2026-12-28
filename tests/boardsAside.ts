// A pull sets a linked project's boards aside while git resets its fenmyr/ folder (#518). A stop part-way, here the
// app killed while git runs, loses none of what wasn't committed: the next start puts it back. A save or a removal
// made while git runs is kept and made after, so the boards held from before the pull never write over it. On real git,
// no window.
import assert from 'node:assert';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-aside-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
for (const [k, v] of Object.entries({ NAME: 'Test', EMAIL: 'test@example.com' })) {
  process.env[`GIT_AUTHOR_${k}`] = v;
  process.env[`GIT_COMMITTER_${k}`] = v;
}
const storage = await import('../src/host/storage.ts');
const { pullAfterRead } = await import('../src/host/repoRead.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo'),
  remote = path.join(work, 'remote.git'),
  other = path.join(work, 'other');
const gitIn = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
const git = (...args: string[]) => gitIn(repo, ...args);
for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
storage.saveFolders({
  projects: [{ id: 'p', name: 'P', repo: { path: repo } }],
  folders: [{ id: 'f', name: 'F', project: 'p' }],
  order: {},
});
const board = (id: string, name: string) => ({ id, v: 12, name, folder: 'f', cards: [], wires: [] });
const inRepo = (rel: string) => path.join(repo, 'fenmyr', rel);
const nameIn = (id: string) => {
  const file = inRepo(`boards/${id}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).name : null;
};
const asideLeft = () => (fs.existsSync(P.asideDir) ? fs.readdirSync(P.asideDir) : []);

storage.save(board('kept', 'Committed'));
storage.save(board('gone', 'Committed'));
git('add', '-A');
git('commit', '-qm', 'start');
git('remote', 'add', 'origin', remote);
git('push', '-q', '-u', 'origin', 'main');
execFileSync('git', ['clone', '-q', remote, other]);

// Another computer pushes a change to a file that isn't a board, so a pull has something to merge and no board to read in.
let pushes = 0;
const upstreamMoves = () => {
  gitIn(other, 'pull', '-q');
  fs.writeFileSync(path.join(other, 'README.md'), `push ${++pushes}\n`);
  gitIn(other, 'add', '-A');
  gitIn(other, 'commit', '-qm', `push ${pushes}`);
  gitIn(other, 'push', '-q');
};

// Git runs this once it has merged, with the boards aside: it says so, then holds git there for a while.
const merged = path.join(work, 'merged'),
  ended = path.join(work, 'ended');
const hook = path.join(repo, '.git', 'hooks', 'post-merge');
fs.writeFileSync(hook, `#!/bin/sh\ntouch '${merged}'\nsleep 2\ntouch '${ended}'\n`, { mode: 0o755 });
const hookReset = () => {
  for (const f of [merged, ended]) fs.rmSync(f, { force: true });
};

const c = checks();

await c.check(
  'the app killed while git pulls loses no board that wasn’t committed: the next start puts it back',
  async () => {
    upstreamMoves();
    hookReset();
    storage.save(board('kept', 'Not committed'));
    storage.save(board('fresh', 'Fresh'));
    // a board that didn't parse, as keepAside leaves it
    fs.writeFileSync(inRepo('boards/broken.json.bad-1'), '{ half a board');
    const app = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { pullAfterRead } = await import(${JSON.stringify(new URL('../src/host/repoRead.ts', import.meta.url).href)});
       await pullAfterRead(${JSON.stringify(repo)}, null);`,
      ],
      { env: process.env, stdio: 'inherit' },
    );
    const exited = new Promise(done => app.on('exit', done));
    await eventually(() => fs.existsSync(merged), true, { label: 'git merged with the boards aside' });
    app.kill('SIGKILL');
    await exited;
    await eventually(() => fs.existsSync(ended), true, { label: 'git finished' });
    assert.strictEqual(nameIn('fresh'), null, 'git took the board away, as a pull does while it runs');
    storage.forget();
    // what the app does as it starts, before the page lists the boards
    storage.settle();
    assert.strictEqual(storage.load('kept')?.name, 'Not committed');
    assert.strictEqual(storage.load('fresh')?.name, 'Fresh');
    assert.strictEqual(fs.readFileSync(inRepo('boards/broken.json.bad-1'), 'utf8'), '{ half a board');
    assert.ok(fs.existsSync(path.join(repo, 'README.md')), 'the pull itself happened');
    assert.deepStrictEqual(asideLeft(), [], 'nothing is left aside once it is back');
  },
);

await c.check('a save or a removal made while git pulls is kept, and isn’t written over by what was held', async () => {
  git('add', '-A');
  git('commit', '-qm', 'more', '--allow-empty');
  git('push', '-q');
  upstreamMoves();
  hookReset();
  storage.save(board('kept', 'Before the pull'));
  const pulling = pullAfterRead(repo, null);
  await eventually(() => fs.existsSync(merged), true, { label: 'git merged with the boards aside' });
  storage.save(board('kept', 'Saved while git ran'));
  storage.save(board('during', 'Made while git ran'));
  storage.remove('gone');
  assert.notStrictEqual(nameIn('kept'), 'Saved while git ran', 'nothing is written into the repo while git runs');
  assert.deepStrictEqual(await pulling, { kind: 'pulled' });
  assert.strictEqual(storage.load('kept')?.name, 'Saved while git ran');
  assert.strictEqual(nameIn('kept'), 'Saved while git ran');
  assert.strictEqual(storage.load('during')?.name, 'Made while git ran');
  assert.strictEqual(storage.load('gone'), null);
  assert.strictEqual(nameIn('gone'), null);
  assert.ok(!storage.list().some(b => b.id === 'gone'));
  // the person's own file, so its line endings are as their git has them
  assert.strictEqual(fs.readFileSync(path.join(repo, 'README.md'), 'utf8').trimEnd(), `push ${pushes}`);
  assert.deepStrictEqual(asideLeft(), []);
});

await c.check('held files whose list can’t be read are kept to recover, and a hold stopped before git ran goes', () => {
  const unread = path.join(P.asideDir, '0123456789abcdef'),
    unfinished = path.join(P.asideDir, 'fedcba9876543210');
  fs.mkdirSync(unread, { recursive: true });
  fs.writeFileSync(path.join(unread, 'aside.json'), '{ half a list');
  fs.writeFileSync(path.join(unread, '0'), 'a held board');
  fs.mkdirSync(unfinished, { recursive: true });
  fs.writeFileSync(path.join(unfinished, '0'), 'copied before git ran');
  storage.settle();
  const left = asideLeft();
  assert.strictEqual(left.length, 1, left.join());
  assert.match(left[0] ?? '', /^0123456789abcdef\.kept-\d+$/);
  assert.strictEqual(fs.readFileSync(path.join(P.asideDir, left[0] ?? '', '0'), 'utf8'), 'a held board');
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
