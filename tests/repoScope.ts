// What a commit takes (#385): one prototype with the files and assets they all share, or everything in prototypes/ and
// the boards kept in fenmyr/ (#518). The person's other files stay as they were, staged or not. Real git, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type CommitScope, inCommit } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const { commit, status } = await import('../src/host/git.ts');

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-scope-')));
const ONE: CommitScope = { kind: 'prototype', dir: 'prototypes/one' },
  ALL: CommitScope = { kind: 'project' };

// a repo with three prototypes committed, and then work of every kind in it
function repoWith(name: string) {
  const repo = path.join(work, name);
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), text);
  };
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  git('config', 'user.name', 'T');
  git('config', 'user.email', 't@e.st');
  for (const p of ['one', 'two', 'gone']) write(`prototypes/${p}/index.html`, p);
  write('README.md', 'mine');
  git('add', '-A');
  git('commit', '-qm', 'start');
  return { repo, git, write, took: () => git('show', '--name-only', '--format=', '--no-renames').split('\n') };
}
function changeAll(r: ReturnType<typeof repoWith>) {
  r.write('prototypes/one/index.html', 'one, changed');
  r.write('prototypes/two/index.html', 'two, changed');
  fs.rmSync(path.join(r.repo, 'prototypes/gone'), { recursive: true });
  r.write('prototypes/design.md', 'shared');
  r.write('prototypes/assets/logos/mark.svg', '<svg/>');
  r.write('README.md', 'mine, changed');
  r.git('add', 'README.md');
  r.write('assets/own.png', 'theirs');
  r.write('fenmyr/boards/plan.json', '{}');
  r.write('fenmyr/project.json', '{}');
}

const c = checks();
try {
  await c.check(
    'a project commit takes every prototype and the boards, the removed one too, and leaves the rest',
    async () => {
      const r = repoWith('all');
      changeAll(r);
      await commit(r.repo, ALL, 'All');
      assert.deepEqual(r.took(), [
        'fenmyr/boards/plan.json',
        'fenmyr/project.json',
        'prototypes/assets/logos/mark.svg',
        'prototypes/design.md',
        'prototypes/gone/index.html',
        'prototypes/one/index.html',
        'prototypes/two/index.html',
      ]);
      assert.equal(r.git('status', '--porcelain'), 'M  README.md\n?? assets/');
    },
  );

  await c.check('a prototype’s commit takes its folder, the shared files and the assets', async () => {
    const r = repoWith('one');
    changeAll(r);
    await commit(r.repo, ONE, 'One');
    assert.deepEqual(r.took(), [
      'prototypes/assets/logos/mark.svg',
      'prototypes/design.md',
      'prototypes/one/index.html',
    ]);
    assert.match(r.git('status', '--porcelain'), /^M {2}README\.md$/m);
    assert.match(r.git('status', '--porcelain'), /^\?\? fenmyr\/$/m, 'the boards wait for the project’s commit');
  });

  await c.check('what the bar counts is what a commit takes', async () => {
    for (const scope of [ONE, ALL]) {
      const r = repoWith(`count-${scope.kind}`);
      changeAll(r);
      const s = await status(r.repo);
      const counted = s.kind === 'repo' ? s.changed.filter(x => inCommit(scope, x.path)).map(x => x.path) : [];
      await commit(r.repo, scope, 'Counted');
      assert.deepEqual(counted.sort(), r.took().sort());
    }
  });

  await c.check('removing the assets folder is committed, and an empty one is no trouble', async () => {
    const r = repoWith('assets');
    r.write('prototypes/assets/mark.svg', '<svg/>');
    await commit(r.repo, ONE, 'Add');
    fs.rmSync(path.join(r.repo, 'prototypes/assets/mark.svg'));
    await commit(r.repo, ONE, 'Remove');
    assert.deepEqual(r.took(), ['prototypes/assets/mark.svg']);
    r.write('prototypes/one/index.html', 'again');
    await commit(r.repo, ONE, 'With an empty folder');
    assert.deepEqual(r.took(), ['prototypes/one/index.html']);
  });

  await c.check('boards alone are a project’s commit, never a prototype’s', async () => {
    const r = repoWith('boards');
    r.write('fenmyr/boards/plan.json', '{}');
    await assert.rejects(commit(r.repo, ONE, 'None'), /nothing new to commit/);
    await commit(r.repo, ALL, 'Boards');
    assert.deepEqual(r.took(), ['fenmyr/boards/plan.json']);
  });

  await c.check('with nothing in prototypes/ to commit, it says so and commits nothing', async () => {
    const r = repoWith('none'),
      head = r.git('rev-parse', 'HEAD');
    r.write('README.md', 'mine, changed');
    await assert.rejects(commit(r.repo, ALL, 'None'), /nothing new to commit/);
    await assert.rejects(commit(r.repo, ONE, 'None'), /nothing new to commit/);
    assert.equal(r.git('rev-parse', 'HEAD'), head);
  });
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
