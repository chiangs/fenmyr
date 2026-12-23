// Looking up a folder's repo (topLevel in src/host/git.ts): calls that arrive together share one git run and its answer,
// each folder gets its own, and nothing is kept afterwards, so a repo that is gone is noticed by the next call. No window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-top-level-')));
const repo = (name: string) => {
  const dir = path.join(work, name);
  fs.mkdirSync(path.join(dir, 'inside'), { recursive: true });
  execFileSync('git', ['-C', dir, 'init', '-q']);
  return dir;
};
const one = repo('one'),
  two = repo('two');

// a git first on the PATH that notes each run and hands it on
const real = execFileSync('sh', ['-c', 'command -v git']).toString().trim(),
  bin = path.join(work, 'bin'),
  noted = path.join(work, 'runs');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho run >> "${noted}"\nexec "${real}" "$@"\n`, { mode: 0o755 });
// the host runs git from its own folder, which is made under XDG_DATA_HOME
process.env.HOME = work;
process.env.XDG_DATA_HOME = work;
process.env.PATH = `${bin}:${process.env.PATH ?? ''}`;
const { topLevel } = await import('../src/host/git.ts');

// how many times git ran while `ask` did its work
async function runs<T>(ask: () => Promise<T>) {
  fs.writeFileSync(noted, '');
  const got = await ask();
  return { got, count: fs.readFileSync(noted, 'utf8').split('\n').filter(Boolean).length };
}

const c = checks();
try {
  await c.check('a hundred calls at once run git once and all get the repo', async () => {
    const { got, count } = await runs(() =>
      Promise.all(Array.from({ length: 100 }, () => topLevel(path.join(one, 'inside')))),
    );
    assert.deepStrictEqual([...new Set(got)], [one]);
    assert.strictEqual(count, 1);
  });
  await c.check('two folders at once get their own answers', async () => {
    const { got, count } = await runs(() => Promise.all([topLevel(one), topLevel(two), topLevel(one)]));
    assert.deepStrictEqual(got, [one, two, one]);
    assert.strictEqual(count, 2);
  });
  await c.check('a call after the answer asks git again', async () => {
    const { count } = await runs(async () => {
      await topLevel(one);
      await topLevel(one);
    });
    assert.strictEqual(count, 2);
  });
  await c.check('a repo that is gone is noticed, by all who ask together, and again once it is back', async () => {
    fs.renameSync(path.join(one, '.git'), path.join(one, 'away'));
    assert.deepStrictEqual(await Promise.all([topLevel(one), topLevel(one)]), [null, null]);
    fs.renameSync(path.join(one, 'away'), path.join(one, '.git'));
    assert.strictEqual(await topLevel(one), one);
  });
  await c.check('a folder that is no full path is refused as before', async () => {
    await assert.rejects(topLevel('somewhere'), /full path/);
  });
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('TOP LEVEL ONCE OK');
