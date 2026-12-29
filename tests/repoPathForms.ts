// A linked repo's folder is C:\Users\ann\acme on Windows and /home/ann/acme elsewhere, and a path inside it always has /.
// Both forms are read back, named, compared and looked inside the same way, whichever system this runs on.
import assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gitPath, isInside, realFolder } from '../src/host/inside.ts';
import { exists } from '../src/host/prototypes.ts';
import type { Project } from '../src/shared/model.ts';
import { folderName, PROTO_DIR, placeIn, protoDir, protoSlug, readRepoLink, repoClash } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('a link is read back from the library, on a drive, a share or from /', () => {
  for (const at of ['/home/ann/acme', 'C:\\Users\\ann\\acme', 'C:/Users/ann/acme', '\\\\nas\\work\\acme'])
    assert.equal(readRepoLink({ path: at })?.path, at);
  for (const at of ['acme', './acme', 'C:acme', '', 'https://github.com/a/b'])
    assert.equal(readRepoLink({ path: at }), null, at);
});
await c.check('a folder is called by the last part of its path', () => {
  assert.equal(folderName('/home/ann/acme'), 'acme');
  assert.equal(folderName('/home/ann/acme/'), 'acme');
  assert.equal(folderName('C:\\Users\\ann\\acme'), 'acme');
  assert.equal(folderName('C:/Users/ann/acme'), 'acme');
  assert.equal(folderName('/home/ann/a\\b'), 'a\\b', 'a name can hold \\ where / parts a path');
});
await c.check('a place inside a repo has /, and a neighbour isn’t inside', () => {
  assert.equal(placeIn('C:\\work\\acme', 'C:\\work\\acme\\prototypes\\leave'), 'prototypes/leave');
  assert.equal(placeIn('C:\\work\\acme', 'c:\\Work\\acme\\prototypes\\Leave'), 'prototypes/Leave', 'other capitals');
  assert.equal(placeIn('/work/acme', '/work/acme/prototypes/leave'), 'prototypes/leave');
  assert.equal(placeIn('/work/acme', '/work/acme'), '');
  assert.equal(placeIn('/work/acme', '/work/acme-two/x'), null);
  assert.equal(placeIn('/work/acme', '/Work/acme/x'), null, 'capitals count where the system says so');
  assert.equal(placeIn('C:\\work\\acme', 'C:\\work\\acme-two'), null);
});
await c.check('two projects can’t share a repo, or one inside the other', () => {
  const project = (id: string, at: string): Project => ({ id, name: id, open: true, repo: { path: at } });
  const all = [project('one', 'C:\\work\\acme')];
  for (const at of ['C:\\work\\acme', 'c:\\work\\ACME', 'C:\\work\\acme\\sub', 'C:\\work'])
    assert.equal(repoClash(all, 'two', at)?.id, 'one', at);
  assert.equal(repoClash(all, 'two', 'C:\\work\\acme2'), null);
  assert.equal(repoClash(all, 'one', 'C:\\work\\acme'), null, 'its own');
});
await c.check('no prototype gets a name Windows keeps for itself', () => {
  for (const name of ['Con', 'NUL', 'aux', 'com1', 'LPT9']) {
    const slug = protoSlug(name);
    assert.equal(slug, `${name.toLowerCase()}-prototype`);
    assert.match(protoDir(slug), PROTO_DIR);
  }
  assert.equal(protoSlug('Console'), 'console');
});
await c.check('the host asks the same of this system’s own paths', () => {
  const root = path.resolve('work', 'acme');
  assert.ok(isInside(root, path.join(root, 'prototypes', 'leave')));
  assert.ok(isInside(root, path.join(root, '..notes')), 'a name can start with two dots');
  for (const out of [root, path.dirname(root), `${root}-two`, path.join(root, '..', 'other')])
    assert.ok(!isInside(root, out), out);
  assert.equal(gitPath(root, path.join(root, 'fenmyr', 'boards', 'b.json')), 'fenmyr/boards/b.json');
});
await c.check('a folder reached through a link is the folder it leads to', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-forms-'));
  try {
    fs.mkdirSync(path.join(work, 'acme'));
    // a junction needs no rights of its own on Windows, and is a plain link elsewhere
    fs.symlinkSync(path.join(work, 'acme'), path.join(work, 'link'), 'junction');
    assert.equal(realFolder(path.join(work, 'link')), realFolder(path.join(work, 'acme')));
    assert.equal(realFolder(path.join(work, 'gone')), path.join(work, 'gone'));
    execFileSync('git', ['init', '-q', path.join(work, 'acme')]);
    fs.mkdirSync(path.join(work, 'acme', 'prototypes', 'leave'), { recursive: true });
    assert.ok(await exists(path.join(work, 'link'), 'prototypes/leave'), 'a repo linked that way is still there');
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
if (process.platform === 'win32')
  await c.check('a folder reached by its short name, as C:\\Users\\RUNNER~1 is, is the same folder', async () => {
    const work = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-short-name-')));
    try {
      execFileSync('git', ['init', '-q', work]);
      fs.mkdirSync(path.join(work, 'prototypes', 'leave'), { recursive: true });
      const short = spawnSync('cmd', ['/d', '/s', '/c', `for %I in ("${work}") do @echo %~sI`], {
        encoding: 'utf8',
        windowsVerbatimArguments: true,
      }).stdout.trim();
      assert.match(short, /~\d/, 'the drive gives short names');
      assert.equal(realFolder(short), work);
      assert.ok(await exists(short, 'prototypes/leave'));
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  });
c.done();
