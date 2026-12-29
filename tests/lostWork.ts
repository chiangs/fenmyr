// Two ways back to another version that must not lose work (#953): Take GitHub's version keeps what isn't committed or
// stops, and Bring it back finds a prototype's code in git after its removal was committed. Real git, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';

process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const { takeTheirs } = await import('../src/host/gitPull.ts');
const { restore } = await import('../src/host/prototypes.ts');

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-lost-')));
const DIR = 'prototypes/one';
const PAGE = `${DIR}/index.html`;

// a repo one commit away from GitHub's, with the same page changed on both sides
function clashed(name: string) {
  const github = path.join(work, `${name}.git`),
    repo = path.join(work, name),
    other = path.join(work, `${name}-teammate`);
  const git = (dir: string, ...args: string[]) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], { encoding: 'utf8' });
  const write = (dir: string, file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', github]);
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  write(repo, PAGE, 'start');
  write(repo, 'notes.txt', 'start');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'start');
  git(repo, 'remote', 'add', 'origin', github);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  execFileSync('git', ['clone', '-q', github, other]);
  write(other, PAGE, 'theirs');
  write(other, 'new.txt', 'theirs');
  git(other, 'add', '-A');
  git(other, 'commit', '-qm', 'theirs');
  git(other, 'push', '-q');
  write(repo, PAGE, 'mine');
  git(repo, 'commit', '-qam', 'mine');
  git(repo, 'fetch', '-q');
  return {
    repo,
    git: (...args: string[]) => git(repo, ...args),
    write: (file: string, text: string) => write(repo, file, text),
    read: (file: string) => fs.readFileSync(path.join(repo, file), 'utf8'),
  };
}

const c = checks();
try {
  await c.check('Take GitHub’s version keeps a change that isn’t committed in another file', async () => {
    const r = clashed('unrelated');
    r.write('notes.txt', 'not committed');
    await takeTheirs(r.repo);
    assert.equal(r.read(PAGE), 'theirs');
    assert.equal(r.read('notes.txt'), 'not committed');
  });
  await c.check('it keeps staged work too', async () => {
    const r = clashed('staged');
    r.write('draft.txt', 'staged');
    r.git('add', 'draft.txt');
    await takeTheirs(r.repo);
    assert.equal(r.read(PAGE), 'theirs');
    assert.equal(r.read('draft.txt'), 'staged');
  });
  for (const [what, file] of [
    ['a change to a file GitHub’s version replaces', PAGE],
    ['a new file where GitHub’s version has one', 'new.txt'],
  ] as const)
    await c.check(`it stops for ${what}, and says to commit first`, async () => {
      const r = clashed(file === PAGE ? 'same' : 'new');
      r.write(file, 'not committed');
      await assert.rejects(takeTheirs(r.repo), /Commit them first, then pull again/);
      assert.equal(r.read(file), 'not committed');
      assert.equal(r.git('log', '-1', '--format=%s').trim(), 'mine', 'and the branch stays where it was');
    });

  await c.check('Bring it back finds the code after its removal was committed', async () => {
    const r = clashed('removed');
    r.git('rm', '-rq', DIR);
    r.git('commit', '-qm', 'Remove it');
    r.write('notes.txt', 'later');
    r.git('commit', '-qam', 'Something else since');
    assert.equal(await restore(r.repo, DIR, 'One', 'html'), 'restored');
    assert.equal(r.read(PAGE), 'mine');
  });
  await c.check('and makes a fresh start only when git never had it', async () => {
    const r = clashed('never');
    assert.equal(await restore(r.repo, 'prototypes/two', 'Two', 'html'), 'fresh');
    assert.match(r.read('prototypes/two/index.html'), /<title>Two<\/title>/);
  });
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
