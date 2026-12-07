// The host runs git one way only, through runGit, so a repo's own settings (core.fsmonitor runs a program) can't run its
// code when Fenmyr touches the repo. No app runs here: the rule is a scan of src/host, and the behaviour is real git in a
// throwaway repo, reached through prototypes.ts, which imports in plain Node.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const host = path.join(import.meta.dirname, '..', 'src', 'host');

// the rule
const CALL = /\b(run|spawn|execFile|execFileSync)\(\s*['"`]git['"`]/g;
const found: string[] = [];
let allowed = 0;
for (const name of fs.readdirSync(host, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts'))) {
  const text = fs.readFileSync(path.join(host, name), 'utf8');
  for (const m of text.matchAll(CALL)) {
    const line = text.slice(0, m.index).split('\n').length;
    const same = text.split('\n')[line - 1] ?? '';
    if (name === 'git.ts' && same.includes('...SAFE')) allowed++;
    else found.push(`src/host/${name}:${line}`);
  }
}
assert.deepStrictEqual(found, [], `git is run outside runGit at ${found.join(', ')}`);
assert.strictEqual(allowed, 1, 'runGit in git.ts is the one call that starts git');

// the behaviour
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-gitsafe-')));
process.env.GIT_CONFIG_GLOBAL = path.join(work, 'no-global');
process.env.GIT_CONFIG_NOSYSTEM = '1';
const repo = path.join(work, 'acme');
const marker = path.join(work, 'fsmonitor-ran');
const hook = path.join(work, 'hook.sh');
fs.writeFileSync(hook, `#!/bin/sh\necho ran >> '${marker}'\n`, { mode: 0o755 });
const sh = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], { encoding: 'utf8' });
fs.mkdirSync(path.join(repo, 'prototypes', 'one'), { recursive: true });
sh('init', '-q');
fs.writeFileSync(path.join(repo, 'prototypes', 'one', 'index.html'), '<title>One</title>');
sh('add', '.');
sh('commit', '-q', '-m', 'one');
sh('config', 'core.fsmonitor', hook);

// the proof means something: git as it runs without the flags does run the repo's program
sh('status');
assert.ok(fs.existsSync(marker), 'a plain git status runs core.fsmonitor, so the test can see it');
fs.rmSync(marker);

const { rename, restore, lastChange } = await import('../src/host/prototypes.ts');
await rename(repo, 'prototypes/one', 'Two'); // git mv
await restore(repo, 'prototypes/two', 'Two', 'html'); // git checkout
await lastChange(repo, 'prototypes/two'); // git log
assert.ok(fs.existsSync(path.join(repo, 'prototypes', 'two')), 'git mv ran and moved the folder');
assert.ok(!fs.existsSync(marker), "a repo's own core.fsmonitor ran through the host's git");

fs.rmSync(work, { recursive: true, force: true });
console.log('git safe: ok');
