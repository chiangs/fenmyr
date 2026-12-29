// The host's git and gh, against real git in a throwaway folder and a stand-in gh, with no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { standIn } from './support/standIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-git-')));
const repo = path.join(work, 'acme'),
  sub = path.join(repo, 'prototypes'),
  plain = path.join(work, 'plain'),
  bin = path.join(work, 'bin'),
  data = path.join(work, 'data');
for (const d of [repo, plain, bin, data]) fs.mkdirSync(d);
const ghJSON = {
  hosts: {
    'github.com': [
      { state: 'success', active: true, host: 'github.com', login: 'work-me' },
      { state: 'error', active: false, host: 'github.com', login: 'home-me' },
    ],
  },
};
standIn(bin, 'gh', 'sh', `[ "$*" = "auth status --json hosts" ] && echo '${JSON.stringify(ghJSON)}'\n`);
// git as the test runs it, apart from anyone's own settings
const sh = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], {
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
  });

// the host keeps its files and its git settings under HOME and XDG_DATA_HOME, as the app does with a data folder of its own
process.env.HOME = data;
process.env.XDG_DATA_HOME = data;
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH ?? ''}`;
const git = await import('../src/host/git.ts');
const gh = await import('../src/host/gh.ts');

const refusal = async (what: Promise<unknown>) => {
  try {
    await what;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  return assert.fail('it should have refused');
};
const inRepo = async (dir: string) => {
  const s = await git.status(dir);
  assert(s.kind === 'repo', `${dir} is a repo`);
  return s;
};

try {
  assert.match(await refusal(git.status('acme')), /full path/, 'a relative path is refused');
  assert.deepStrictEqual(await git.status(path.join(work, 'gone')), { kind: 'missing' });
  assert.deepStrictEqual(await git.status(plain), { kind: 'folder' });

  const fresh = await git.init(repo);
  assert.deepStrictEqual(fresh, {
    kind: 'repo',
    root: repo,
    branch: 'main',
    head: null,
    upstream: null,
    ahead: 0,
    behind: 0,
    changed: [],
    remotes: [],
    identity: { name: '', email: '' },
  });
  assert.match(await refusal(git.init(repo)), /already a git repo/);

  fs.mkdirSync(sub);
  fs.writeFileSync(path.join(sub, 'a.txt'), 'a');
  assert.strictEqual((await inRepo(sub)).root, repo, 'a subfolder finds its repo');
  assert.match(await refusal(git.init(sub)), /inside the git repo at/, 'no repo inside a repo');

  assert.match(await refusal(git.setIdentity(repo, 'Me', 'nope', false)), /email/);
  const named = await git.setIdentity(repo, 'Ann Lee', 'ann@example.com', false);
  assert(named.kind === 'repo');
  assert.deepStrictEqual(named.identity, { name: 'Ann Lee', email: 'ann@example.com' });
  assert.ok(!fs.existsSync(path.join(data, '.gitconfig')), 'a name for this repo stays in this repo');

  fs.mkdirSync(path.join(sub, 'card', 'src'), { recursive: true });
  fs.writeFileSync(path.join(sub, 'card', 'src', 'App.tsx'), 'x');
  fs.writeFileSync(path.join(sub, 'package.json'), '{}');
  fs.writeFileSync(path.join(repo, 'notes.txt'), 'n');
  const unborn = await inRepo(repo);
  assert.strictEqual(unborn.head, null, 'a repo nobody has committed to says so');
  assert.ok(
    unborn.changed.some(c => c.path === 'prototypes/card/src/App.tsx'),
    'a new prototype’s files are listed one by one, not as prototypes/',
  );
  sh(repo, 'remote', 'add', 'origin', 'https://example.com/acme.git');
  assert.match(
    await refusal(git.push(repo, null)),
    /nothing to push yet\. Commit this prototype first/,
    'a push before any commit says what to do',
  );
  sh(repo, 'remote', 'remove', 'origin');
  await git.commit(repo, { kind: 'prototype', dir: 'prototypes/card' }, 'Card');
  assert.deepStrictEqual(
    sh(repo, 'show', '--name-only', '--format=', 'HEAD').toString().trim().split('\n'),
    ['prototypes/a.txt', 'prototypes/card/src/App.tsx', 'prototypes/package.json'],
    'the first commit takes the prototype and the files prototypes share, and nothing else',
  );
  fs.rmSync(path.join(repo, 'notes.txt'));

  fs.writeFileSync(path.join(repo, 'keep.txt'), 'k');
  fs.writeFileSync(path.join(repo, 'gone.txt'), 'g');
  sh(repo, 'add', '-A');
  sh(repo, 'commit', '-qm', 'first');
  const bare = path.join(work, 'bare.git');
  execFileSync('git', ['clone', '-q', '--bare', repo, bare]);
  sh(repo, 'remote', 'add', 'backup', bare);
  sh(repo, 'remote', 'add', 'origin', 'https://ann:s3cret@example.com/acme.git');
  sh(repo, 'fetch', '-q', 'backup');
  sh(repo, 'branch', '-q', '-u', 'backup/main');
  sh(repo, 'mv', 'prototypes/a.txt', 'prototypes/b.txt');
  fs.writeFileSync(path.join(repo, 'new file.txt'), 'n');
  sh(repo, 'commit', '-qm', 'second');
  sh(repo, 'mv', 'prototypes/b.txt', 'prototypes/c.txt');
  fs.writeFileSync(path.join(repo, 'new file.txt'), 'changed');
  fs.writeFileSync(path.join(repo, 'keep.txt'), 'edited');
  fs.rmSync(path.join(repo, 'gone.txt'));
  fs.writeFileSync(path.join(repo, 'staged.txt'), 's');
  sh(repo, 'add', 'staged.txt');

  const marker = path.join(work, 'ran');
  fs.writeFileSync(path.join(work, 'hook.sh'), `#!/bin/sh\ntouch ${marker}\n`, { mode: 0o755 });
  sh(repo, 'config', 'core.fsmonitor', path.join(work, 'hook.sh'));

  const st = await inRepo(repo);
  assert.strictEqual(st.upstream, 'backup/main');
  assert.strictEqual(st.ahead, 1, 'one commit not yet pushed');
  assert.strictEqual(st.behind, 0);
  assert.deepStrictEqual(st.changed, [
    { path: 'gone.txt', change: 'deleted' },
    { path: 'keep.txt', change: 'modified' },
    { path: 'prototypes/c.txt', change: 'renamed' },
    { path: 'staged.txt', change: 'added' },
    { path: 'new file.txt', change: 'untracked' },
  ]);
  assert.deepStrictEqual(st.remotes, [
    { name: 'backup', url: bare },
    { name: 'origin', url: 'https://example.com/acme.git' },
  ]);
  assert.ok(!JSON.stringify(st).includes('s3cret'), 'a password in a remote address never reaches the page');
  assert.ok(!fs.existsSync(marker), 'reading a repo never runs a program its settings name');

  assert.deepStrictEqual(await gh.status(), {
    kind: 'ready',
    accounts: [
      { host: 'github.com', login: 'work-me', active: true, ok: true },
      { host: 'github.com', login: 'home-me', active: false, ok: false },
    ],
  });
  console.log('GIT OK');
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
