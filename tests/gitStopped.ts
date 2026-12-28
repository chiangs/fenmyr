// Git that is stopped before it answers has said nothing, and is never taken for a no: a pull loses no commit and no board
// and says it didn't finish, a read of what GitHub has marks nothing as read, a set-aside starts nothing, and undoing a
// build or putting its files back deletes nothing. Real git with one answer stopped in each check, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardFile } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-pull-stopped-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
// nobody's own git settings, and not the runner's, which has git change line endings on Windows
process.env.GIT_CONFIG_GLOBAL = path.join(work, 'gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL, '');
for (const [k, v] of Object.entries({ NAME: 'T', EMAIL: 't@e.st' })) {
  process.env[`GIT_AUTHOR_${k}`] = v;
  process.env[`GIT_COMMITTER_${k}`] = v;
}
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const put = (repo: string, files: Record<string, string>, message: string) => {
  for (const [file, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), body);
  }
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', message);
};
const BOARD = boardFile('b');
const named = (name: string) => JSON.stringify({ id: 'b', name, cards: [], wires: [], tray: [] });
// two commits here, each with a board GitHub has changed too and code of its own
function diverged(name: string) {
  const at = path.join(work, name),
    github = path.join(at, 'github.git'),
    here = path.join(at, 'here'),
    there = path.join(at, 'there');
  fs.mkdirSync(here, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', github]);
  git(here, 'init', '-q', '-b', 'main');
  put(here, { [BOARD]: named('start') }, 'Start');
  git(here, 'remote', 'add', 'origin', github);
  git(here, 'push', '-q', '-u', 'origin', 'main');
  execFileSync('git', ['clone', '-q', github, there]);
  put(there, { [BOARD]: named('theirs') }, 'Theirs');
  git(there, 'push', '-q');
  put(here, { [BOARD]: named('one'), 'one.txt': '1\n' }, 'One');
  put(here, { [BOARD]: named('two'), 'two.txt': '2\n' }, 'Two');
  git(here, 'fetch', '-q');
  return here;
}

const { pull, refuseMidRebase } = await import('../src/host/gitPull.ts');
const { atCommit, restore } = await import('../src/host/prototypes.ts');
const { incoming, pullAfterRead } = await import('../src/host/repoRead.ts');
const { keptBeside } = await import('../src/host/aside.ts');
const { markRead } = await import('../src/host/repoReadAt.ts');
const snapshots = await import('../src/host/snapshots.ts');

const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const bin = path.join(work, 'bin');
fs.mkdirSync(bin);
/** Runs `run` with each git call whose words match the shell pattern ended by a signal, as one that is stopped is. */
async function stopping<T>(pattern: string, run: () => Promise<T>): Promise<T | Error> {
  const had = process.env.PATH,
    hit = path.join(work, 'hit');
  fs.rmSync(hit, { force: true });
  fs.writeFileSync(
    path.join(bin, 'git'),
    `#!/bin/sh\ncase "$*" in ${pattern}) : > "${hit}"; kill -TERM $$ ;; esac\nexec "${real}" "$@"\n`,
    { mode: 0o755 },
  );
  process.env.PATH = `${bin}:${had ?? ''}`;
  try {
    return await run().catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
  } finally {
    process.env.PATH = had;
    assert.ok(fs.existsSync(hit), `no git call matched ${pattern}`);
  }
}
const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), 'utf8');

const c = checks();
await c.check('a pull keeps the code of each commit whose board GitHub’s replaces', async () => {
  const repo = diverged('plain');
  assert.deepStrictEqual(await pull(repo), { kind: 'pulled' });
  assert.strictEqual(read(repo, 'one.txt') + read(repo, 'two.txt'), '1\n2\n');
  assert.strictEqual(read(repo, BOARD), named('theirs'));
});
await c.check(
  'a pull comes in when GitHub has nothing left in fenmyr/, as after unlinking on the other computer',
  async () => {
    const repo = diverged('emptied'),
      there = path.join(work, 'emptied', 'there');
    git(there, 'rm', '-rq', 'fenmyr');
    git(there, 'commit', '-qm', 'Unlinked');
    git(there, 'push', '-q');
    git(repo, 'fetch', '-q');
    assert.deepStrictEqual(await pull(repo), { kind: 'pulled' });
    assert.strictEqual(read(repo, 'one.txt') + read(repo, 'two.txt'), '1\n2\n');
    assert.ok(!fs.existsSync(path.join(repo, BOARD)));
  },
);
await c.check('a pull refused before it began says why, whatever language git speaks', async () => {
  const repo = diverged('refused');
  fs.writeFileSync(path.join(repo, 'one.txt'), 'changed\n');
  process.env.LANGUAGE = 'de';
  try {
    await assert.rejects(pull(repo), e => e instanceof Error && !/stopped/.test(e.message));
  } finally {
    delete process.env.LANGUAGE;
  }
  assert.ok(!fs.existsSync(path.join(repo, '.git/rebase-merge')));
});
await c.check('a pull leaves a rebase the person started alone, and what they committed since', async () => {
  const repo = diverged('theirs');
  assert.throws(() => git(repo, 'rebase', '@{u}'));
  git(repo, 'checkout', '-qf', 'main');
  put(repo, { 'later.txt': 'later\n' }, 'Later');
  const at = git(repo, 'rev-parse', 'HEAD');
  await assert.rejects(pull(repo), /partway through a rebase/);
  assert.strictEqual(git(repo, 'rev-parse', 'main'), at);
  assert.ok(fs.existsSync(path.join(repo, 'later.txt')) && fs.existsSync(path.join(repo, '.git/rebase-merge')));
});
// Windows has no signals to end a program with, so the stopped ones run on Linux and the Mac
if (process.platform !== 'win32') {
  for (const [name, pattern] of [
    ['whether a commit has anything left', '*"diff --cached --quiet"'],
    ['which files clash', '*"diff --name-only --diff-filter=U"'],
    ['whether GitHub has the board', '*"ls-tree --name-only HEAD -- "*'],
    ['taking GitHub’s board', '*"checkout HEAD -- "*'],
    ['staging the boards', '*"add -A -- "*'],
    ['going on with the pull', '*"rebase --continue"'],
  ] as const)
    await c.check(`a pull stopped at ${name} leaves the branch as it was and says it didn’t finish`, async () => {
      const repo = diverged(name.replaceAll(' ', '-')),
        before = git(repo, 'rev-parse', 'HEAD');
      const said = await stopping(pattern, () => pull(repo));
      // a commit that still has code never needs the first question answered
      if (!(said instanceof Error)) {
        assert.strictEqual(pattern, '*"diff --cached --quiet"', 'the pull says it worked');
        assert.strictEqual(read(repo, 'one.txt') + read(repo, 'two.txt'), '1\n2\n');
        return;
      }
      assert.match(said.message, /^Git stopped before the pull was done/);
      assert.strictEqual(git(repo, 'rev-parse', 'HEAD'), before);
      assert.strictEqual(git(repo, 'status', '--porcelain'), '');
      assert.strictEqual(git(repo, 'branch', '--show-current'), 'main', 'and no rebase is left half done');
    });

  for (const [name, pattern] of [
    ['which commit GitHub is at', '*"rev-parse --verify -q @{u}"'],
    ['where the two meet', '*"merge-base HEAD "*'],
    ['which boards changed', '*"diff --name-only -z "*'],
    ['what the boards hold', '*"cat-file --batch"'],
  ] as const)
    await c.check(`a read stopped at ${name} fails, and the next one still finds GitHub’s board`, async () => {
      const repo = diverged(name.replaceAll(' ', '-'));
      assert.ok((await stopping(pattern, () => incoming(repo))) instanceof Error, 'it answers as if nothing was new');
      const next = await incoming(repo);
      assert.ok(next.kind === 'read' && next.boards.some(b => b.id === 'b'), JSON.stringify(next));
    });

  await c.check('a pull that can’t go back either says how to, and keeps a copy of the boards beside', async () => {
    const repo = diverged('stuck'),
      mine = named('not committed');
    await incoming(repo).then(r => r.kind === 'read' && markRead(repo, r.commit));
    fs.writeFileSync(path.join(repo, BOARD), mine);
    const stuck = '*"checkout HEAD -- fenmyr/boards"*|*"rebase --abort"';
    const said = await stopping(stuck, () => pullAfterRead(repo, null));
    assert.ok(said instanceof Error && /git rebase --abort/.test(said.message), JSON.stringify(said));
    assert.strictEqual(read(repo, BOARD), mine);
    assert.match(said.message, /copy those files first/);
    // a board changed since is in no copy, so the refusal says what aborting undoes
    await assert.rejects(pullAfterRead(repo, null), /partway through a rebase.*boards included, so copy/);
    assert.throws(() => refuseMidRebase(repo), /partway through a rebase/, 'and nothing is committed on it');
    // what the message says to run resets the board, and the copy still has it
    git(repo, 'rebase', '--abort');
    const [kept] = keptBeside([repo]);
    assert.ok(kept?.root === repo, 'the copy is listed for this repo');
    const held = fs.readdirSync(kept.path).map(f => fs.readFileSync(path.join(kept.path, f), 'utf8'));
    assert.ok(held.includes(mine));
    assert.deepStrictEqual(await pullAfterRead(repo, null), { kind: 'pulled' }, 'and then it pulls');
  });

  for (const which of ['others', 'deleted'])
    await c.check(`setting the boards aside, stopped at the ${which} files, leaves what isn’t committed`, async () => {
      const repo = diverged(`aside-${which}`);
      git(repo, 'reset', '-q', '--hard', '@{u}');
      fs.writeFileSync(path.join(repo, 'fenmyr/notes.txt'), 'mine\n');
      const said = await stopping(`*"ls-files -z --${which}"*`, () => pullAfterRead(repo, null));
      assert.ok(said instanceof Error, JSON.stringify(said));
      assert.strictEqual(read(repo, 'fenmyr/notes.txt'), 'mine\n');
    });

  await c.check('a removed prototype is never taken for one that was never committed', async () => {
    const repo = path.join(work, 'removed'),
      dir = 'prototypes/shop';
    fs.mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    put(repo, { [`${dir}/index.html`]: 'real\n' }, 'Start');
    const first = git(repo, 'rev-parse', 'HEAD');
    assert.ok((await stopping('*" show "*', () => atCommit(repo, dir, first))) instanceof Error, 'a file is left out');
    git(repo, 'rm', '-rq', dir);
    git(repo, 'commit', '-qm', 'Remove');
    const said = await stopping('*"log -1 --format=%H"*', () => restore(repo, dir, 'Shop', 'html'));
    assert.ok(said instanceof Error, String(said));
    assert.ok(!fs.existsSync(path.join(repo, dir)), 'and no starter is written');
    assert.strictEqual(await restore(repo, dir, 'Shop', 'html'), 'restored');
    assert.strictEqual(read(repo, `${dir}/index.html`), 'real\n');
  });

  await c.check(
    'undoing a build or putting files back, stopped at what the snapshot holds, deletes nothing',
    async () => {
      const repo = path.join(work, 'proto'),
        dir = 'prototypes/shop',
        app = `${dir}/app.js`;
      fs.mkdirSync(repo);
      git(repo, 'init', '-q', '-b', 'main');
      put(repo, { [app]: 'old\n', [`${dir}/same.js`]: 'same\n' }, 'Start');
      const commit = await snapshots.snapshot(repo, dir);
      fs.writeFileSync(path.join(repo, app), 'new\n');
      const LS = `*"ls-tree -r -z --name-only ${commit} "*`;
      assert.ok((await stopping(LS, () => snapshots.undo(repo, dir, commit))) instanceof Error);
      assert.ok((await stopping(LS, () => snapshots.putBackExcept(repo, dir, commit, []))) instanceof Error);
      assert.strictEqual(read(repo, app) + read(repo, `${dir}/same.js`), 'new\nsame\n');
      const kept = await stopping(LS, () => snapshots.keepBuild(repo, dir, commit, ['app.js']));
      assert.ok(kept instanceof Error && /Try again/.test(kept.message), String(kept));
      await snapshots.undo(repo, dir, commit);
      assert.strictEqual(read(repo, app) + read(repo, `${dir}/same.js`), 'old\nsame\n');
    },
  );
}
c.done();
fs.rmSync(work, { recursive: true, force: true });
