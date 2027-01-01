// The plan's last line comes only from a checkout that has all of main. tools/plan-stamp.ts prints it there and refuses
// it from one that is behind, and the session-start hook says how far behind that one is and says nothing otherwise.
// Both run on throwaway git repos in a temporary folder, never on this one. No window.
import assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const TOOL = path.join(ROOT, 'tools', 'plan-stamp.ts'),
  HOOK = path.join(ROOT, '.claude', 'hooks', 'behind.ts');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-stamp-'));
// No GIT_ variable from a hook that runs this test may point git at this repo, and git looks for no repo above tmp.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))),
  GIT_CEILING_DIRECTORIES: tmp,
};
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
    cwd: dir,
    encoding: 'utf8',
    env,
    // git's own notes, such as cloning an empty repo, are not the test's to print
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
const commit = (dir: string, words: string) => {
  fs.writeFileSync(path.join(dir, 'file.txt'), words);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', words);
};

// the repo everyone pushes to, a checkout that writes to it, and the checkout a session starts in
const origin = path.join(tmp, 'origin.git'),
  writer = path.join(tmp, 'writer'),
  mine = path.join(tmp, 'mine');
git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
git(tmp, 'clone', '-q', origin, writer);
git(writer, 'checkout', '-q', '-b', 'main');
commit(writer, 'one');
git(writer, 'push', '-q', 'origin', 'main');
git(tmp, 'clone', '-q', origin, mine);

const stamp = (...args: string[]) => spawnSync(process.execPath, [TOOL, ...args], { cwd: mine, encoding: 'utf8', env });
const hook = () =>
  spawnSync(process.execPath, [HOOK], { encoding: 'utf8', input: '{}', env: { ...env, CLAUDE_PROJECT_DIR: mine } });
const tip = () => git(writer, 'rev-parse', '--short', 'HEAD');

const c = checks();
try {
  await c.check('a checkout with all of main gets the line, with main’s commit and today’s date', () => {
    const r = stamp();
    assert.strictEqual(r.status, 0, r.stderr);
    const today = new Date().toISOString().slice(0, 10);
    assert.strictEqual(r.stdout.trim(), `Plan checked against main at ${tip()} (${today}).`);
  });
  await c.check('and the hook says nothing there', () => {
    const r = hook();
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(r.stdout, '');
  });

  commit(writer, 'two');
  commit(writer, 'three');
  git(writer, 'push', '-q', 'origin', 'main');

  await c.check('a checkout two commits behind gets no line, and is told what to do', () => {
    const r = stamp();
    assert.strictEqual(r.status, 1, 'the tool fails');
    assert.strictEqual(r.stdout, '', 'and prints no line to copy');
    assert.match(r.stderr, /is 2 commits behind origin\/main/);
    assert.ok(r.stderr.includes(`(${tip()})`), 'it names the commit main is at, fetched just now');
    assert.match(r.stderr, /git worktree add --detach \.claude\/worktrees\/main origin\/main/);
  });
  await c.check('and the hook tells the session so as it starts', () => {
    const r = hook();
    assert.strictEqual(r.status, 0, 'a hook that fails would stop nothing, so it only says');
    assert.match(r.stdout, /is 2 commits behind origin\/main/);
    assert.match(r.stdout, /worktree/);
  });

  await c.check('local commits on top of all of main still get the line, with main’s commit', () => {
    git(mine, 'merge', '-q', '--ff-only', 'origin/main');
    commit(mine, 'mine');
    const r = stamp();
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes(` at ${tip()} `), 'the commit is main’s, not the local one');
  });

  await c.check('--base stamps a part against its feature branch, and fails when behind it', () => {
    git(writer, 'checkout', '-q', '-b', 'feat/x');
    commit(writer, 'part');
    git(writer, 'push', '-q', 'origin', 'feat/x');
    const r = stamp('--base', 'feat/x');
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /is 1 commit behind origin\/feat\/x/);
    git(mine, 'reset', '-q', '--hard', 'origin/feat/x');
    const ok = stamp('--base', 'feat/x');
    assert.strictEqual(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /^Plan checked against feat\/x at /);
  });

  await c.check('outside a git repo the tool fails and the hook stays quiet', () => {
    const bare = fs.mkdtempSync(path.join(tmp, 'none-'));
    const r = spawnSync(process.execPath, [TOOL], { cwd: bare, encoding: 'utf8', env });
    assert.strictEqual(r.status, 1);
    const h = spawnSync(process.execPath, [HOOK], {
      encoding: 'utf8',
      input: '{}',
      env: { ...env, CLAUDE_PROJECT_DIR: bare },
    });
    assert.strictEqual(h.status, 0);
    assert.strictEqual(h.stdout, '');
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
c.done();
