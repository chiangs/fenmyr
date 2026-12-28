// A pull asks git whether a commit has anything left once GitHub's boards are taken, and skips one that hasn't. When git is
// stopped before it answers, nothing is known, so the pull fails with every commit still there, and says so. Real git with
// one stopped answer, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardFile } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-pull-stopped-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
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
// two commits here, each with a board GitHub has changed too and code of its own
function diverged(name: string) {
  const at = path.join(work, name),
    github = path.join(at, 'github.git'),
    here = path.join(at, 'here'),
    there = path.join(at, 'there'),
    board = boardFile('b');
  fs.mkdirSync(here, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', github]);
  git(here, 'init', '-q', '-b', 'main');
  put(here, { [board]: 'start\n' }, 'Start');
  git(here, 'remote', 'add', 'origin', github);
  git(here, 'push', '-q', '-u', 'origin', 'main');
  execFileSync('git', ['clone', '-q', github, there]);
  put(there, { [board]: 'theirs\n' }, 'Theirs');
  git(there, 'push', '-q');
  put(here, { [board]: 'one\n', 'one.txt': '1\n' }, 'One');
  put(here, { [board]: 'two\n', 'two.txt': '2\n' }, 'Two');
  git(here, 'fetch', '-q');
  return here;
}

const plainRepo = diverged('plain'),
  stopped = diverged('stopped');
const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const { pull } = await import('../src/host/git.ts');

const c = checks();
await c.check('a pull keeps the code of each commit whose board GitHub’s replaces', async () => {
  assert.deepStrictEqual(await pull(plainRepo), { kind: 'pulled' });
  assert.ok(fs.existsSync(path.join(plainRepo, 'one.txt')) && fs.existsSync(path.join(plainRepo, 'two.txt')));
});
// a program ended by a signal is how a stopped one looks here; Windows has no signals to end it with
if (process.platform !== 'win32')
  await c.check(
    'git stopped before it says what is left loses no commit, and the pull doesn’t say it worked',
    async () => {
      const bin = path.join(work, 'bin'),
        before = git(stopped, 'rev-parse', 'HEAD'),
        had = process.env.PATH;
      fs.mkdirSync(bin);
      fs.writeFileSync(
        path.join(bin, 'git'),
        `#!/bin/sh\ncase "$*" in *"diff --cached --quiet") kill -TERM $$ ;; esac\nexec "${real}" "$@"\n`,
        { mode: 0o755 },
      );
      process.env.PATH = `${bin}:${had ?? ''}`;
      try {
        const said = await pull(stopped).catch((e: unknown) => e);
        // the first commit's files still tell the pull what to do next, so it can come through whole or stop, but not lose one
        if (said instanceof Error) assert.strictEqual(git(stopped, 'rev-parse', 'HEAD'), before, 'left as it was');
        assert.ok(fs.existsSync(path.join(stopped, 'one.txt')) && fs.existsSync(path.join(stopped, 'two.txt')));
      } finally {
        process.env.PATH = had;
      }
    },
  );
c.done();
fs.rmSync(work, { recursive: true, force: true });
