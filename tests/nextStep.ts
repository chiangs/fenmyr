// The git bar's next step and Myra's words after a commit, worked out from a git status, and what the host reads from real
// git for them: a clone of an empty repo isn't taken for one GitHub has every commit of, and a fetch, which runs by
// itself, never starts a program that asks the person for a sign-in.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { GitStatus } from '../src/shared/ops.ts';
import { committedWords, nextStep } from '../src/web/repo/nextStep.ts';
import { checks } from './support/checks.ts';

type Repo = Extract<GitStatus, { kind: 'repo' }>;
const origin = [{ name: 'origin', url: 'https://github.com/ann/acme.git' }];
const repo = (over: Partial<Repo>): Repo => ({
  kind: 'repo',
  root: '/acme',
  branch: 'main',
  head: 'abc',
  upstream: 'origin/main',
  ahead: 0,
  behind: 0,
  changed: [],
  remotes: origin,
  identity: { name: 'T', email: 't@e.st' },
  ...over,
});

const c = checks();
await c.check('the step is Pull while GitHub is ahead, then Push, and none when there is nothing to do', () => {
  const cases: [string, GitStatus, ReturnType<typeof nextStep>][] = [
    ['in step', repo({}), null],
    ['commits here', repo({ ahead: 2 }), { kind: 'push' }],
    ['a branch GitHub doesn’t have', repo({ upstream: null }), { kind: 'push' }],
    ['commits there', repo({ behind: 3 }), { kind: 'pull', commits: 3 }],
    ['commits on both sides', repo({ ahead: 1, behind: 2 }), { kind: 'pull', commits: 2 }],
    ['no commit yet', repo({ head: null, upstream: null }), null],
    ['no branch', repo({ branch: null, upstream: null }), null],
    ['not on GitHub', repo({ remotes: [], upstream: null }), null],
    ['a remote that isn’t origin', repo({ remotes: [{ name: 'backup', url: '/b' }], upstream: null }), null],
    ['no repo', { kind: 'missing' }, null],
  ];
  for (const [what, s, step] of cases) assert.deepEqual(nextStep(s), step, what);
});

await c.check('after a commit Myra says the same step, and nothing about GitHub when there is none', () => {
  assert.equal(
    committedWords(repo({ ahead: 1 })),
    'Committed. This version is in the history now. Next, push it to GitHub ✦',
  );
  assert.equal(
    committedWords(repo({ ahead: 1, behind: 1 })),
    'Committed. This version is in the history now. GitHub has newer commits, so pull those next, then push ✦',
  );
  assert.equal(
    committedWords(repo({ remotes: [], upstream: null }), 'The removal'),
    'Committed. The removal is in the history now ✦',
  );
  assert.equal(
    committedWords(repo({ ahead: 1 }), 'This version', true),
    'Committed. This version is in the history now ✦',
    'while boards wait to be reviewed, a push does too',
  );
});

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-next-step-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.GIT_CONFIG_GLOBAL = path.join(work, 'gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL, '[user]\nname = T\nemail = t@e.st\n');
const { fetchOrigin, push, status } = await import('../src/host/git.ts');
const { pullAfterRead } = await import('../src/host/repoRead.ts');
const sh = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });

await c.check('the first commit in a clone of an empty repo is one to push, until it is pushed', async () => {
  const bare = path.join(work, 'empty.git'),
    clone = path.join(work, 'clone');
  sh(work, 'init', '-q', '--bare', '-b', 'main', bare);
  sh(work, 'clone', '-q', bare, clone);
  assert.equal(nextStep(await status(clone)), null, 'nothing is committed yet');
  sh(clone, 'commit', '-q', '--allow-empty', '-m', 'First');
  assert.deepEqual(nextStep(await status(clone)), { kind: 'push' });
  assert.equal(nextStep(await push(clone, null)), null);
});

await c.check('GitHub wants a sign-in: a fetch by itself asks nobody, and one for a pull asks the person', async () => {
  const asked = path.join(work, 'asked'),
    ask = path.join(work, 'ask.sh'),
    dir = path.join(work, 'signed-out');
  fs.writeFileSync(ask, `#!/bin/sh\necho "$1" >> '${asked}'\necho nobody\n`, { mode: 0o755 });
  process.env.GIT_ASKPASS = ask;
  let hits = 0;
  const server = http.createServer((_, res) => {
    hits++;
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="GitHub"' }).end();
  });
  await new Promise<void>(up => {
    server.listen(0, '127.0.0.1', up);
  });
  const at = server.address();
  assert.ok(at && typeof at === 'object');
  sh(work, 'init', '-q', '-b', 'main', dir);
  sh(dir, 'remote', 'add', 'origin', `http://127.0.0.1:${at.port}/ann/acme.git`);
  const questions = () => (fs.existsSync(asked) ? fs.readFileSync(asked, 'utf8') : '');
  const s = await fetchOrigin(dir, null, true);
  assert.equal(s.kind, 'repo');
  assert.ok(hits > 0, 'the server was asked');
  assert.equal(questions(), '', 'the person was not');
  // nothing was ever fetched, so there is nothing to pull once it has asked
  await assert.rejects(pullAfterRead(dir, null));
  server.close();
  assert.match(questions(), /Username/);
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
