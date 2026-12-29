// Deleting a project linked to a repo (#518). Work not pushed yet is named in the question, with Push first, which
// commits and pushes it and asks again. On delete, Fenmyr's own files go to the trash: the repo's fenmyr/ folder, the
// prototypes' code, and the boards in Fenmyr's folder with this computer's parts. A repo the person brought keeps every
// other file; a folder Fenmyr made goes whole, unless something else is in it; a trash that fails loses nothing. The
// trash and GitHub are stood in for.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { heardLine, saidMark } from './support/said.ts';
import { quiet, still } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-delete-linked-')));
const trash = path.join(work, 'trash');
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], {
    encoding: 'utf8',
  }).trim();
const repoAt = (name: string, files: Record<string, string> = {}) => {
  const dir = path.join(work, name);
  fs.mkdirSync(dir);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'T');
  git(dir, 'config', 'user.email', 't@e.st');
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  return dir;
};

const l = await launch();
const { app, page } = l;
// what is trashed lands in a folder the test can read, never the computer's own trash
await app.evaluate(({ shell }, trash) => {
  shell.trashItem = async at => {
    const fsx = process.getBuiltinModule('node:fs');
    fsx.mkdirSync(trash, { recursive: true });
    fsx.renameSync(at, `${trash}/${at.split(/[\\/]/).pop()}`);
  };
}, trash);
const inTrash = (...rel: string[]) => fs.existsSync(path.join(trash, ...rel));

// A project linked to `root`, with a board in the repo, one in Not synced and a prototype.
async function project(id: string, name: string, root: string, made = false) {
  await page.evaluate(
    async ({ id, name, root, made }) => {
      // each check's project is the only one: the check before deleted its own
      await window.Fenmyr.saveFolders({
        projects: [{ id, name, open: true, repo: { path: root, ...(made ? { made } : {}) } }],
        folders: [
          { id: `${id}ns`, name: 'Not synced', project: id, kind: 'notSynced', open: true },
          { id: `${id}f`, name: 'Ideas', project: id, open: true },
          { id: `${id}pf`, name: 'Prototypes', project: id, kind: 'prototyping', open: true },
        ],
        order: {},
      });
      const empty = { cards: [], wires: [], tray: [] };
      await window.Fenmyr.save({
        id: `${id}plan`,
        name: 'Plan',
        folder: `${id}f`,
        chat: [{ who: 'me', text: 'mine', t: 1 }],
        ...empty,
      });
      await window.Fenmyr.save({ id: `${id}mine`, name: 'Mine', folder: `${id}ns`, ...empty });
      const proto = await window.Fenmyr.protoCreate({ root, name: 'Shop', stack: 'html' });
      await window.Fenmyr.save({
        id: `${id}shop`,
        name: 'Shop',
        folder: `${id}pf`,
        kind: 'prototype',
        proto,
        ...empty,
      });
      await window.__fenmyr.refreshBoards();
    },
    { id, name, root, made },
  );
}

const head = (name: string) =>
  page.locator('#boards .node.project > .node-head', {
    has: page.locator('.fname', { hasText: new RegExp(`^${name}$`) }),
  });
const question = () => page.locator('#rowMenu .rm-sub');
async function ask(name: string, words: RegExp) {
  await head(name).click({ button: 'right' });
  await page.click('#rowMenu [data-m="del"]');
  await question().filter({ hasText: words }).waitFor();
  // the menu widens as it turns into the question, and the lag run holds that back: a press aimed before it lands outside
  // the menu, which closes it
  await still(page);
}
async function yes(name: string) {
  await page.click('#rowMenu [data-m="yes"]');
  await head(name).waitFor({ state: 'detached' });
  await quiet(page, { motion: false });
}
const names = () => page.evaluate(async () => (await window.Fenmyr.list()).map(b => b.name));

const c = checks();
try {
  await c.check('work not pushed is named, and Push first sends it before the project is deleted', async () => {
    const remote = path.join(work, 'remote.git');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    const repo = repoAt('acme', { 'README.md': 'mine\n' });
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'start');
    git(repo, 'remote', 'add', 'origin', remote);
    git(repo, 'push', '-q', '-u', 'origin', 'main');
    await project('pa', 'Acme', repo);
    await ask('Acme', /changed files aren’t pushed yet\./);
    assert.match(
      await question().innerText(),
      /^Its boards and the code in acme\/prototypes\/shop move to the trash\./,
    );
    await page.click('#rowMenu [data-m="push"]');
    await page.locator('#rowMenu [data-m="push"]').waitFor({ state: 'detached' });
    assert.doesNotMatch(await question().innerText(), /pushed yet/);
    const pushed = execFileSync('git', ['--git-dir', remote, 'ls-tree', '-r', '--name-only', 'main'], {
      encoding: 'utf8',
    });
    assert.match(pushed, /^fenmyr\/boards\/paplan\.json$/m);
    assert.match(pushed, /^prototypes\/shop\/index\.html$/m);
    assert.doesNotMatch(pushed, /pamine/, 'Not synced stays on this computer');
    await yes('Acme');
    assert.match(
      execFileSync('git', ['--git-dir', remote, 'ls-tree', '-r', '--name-only', 'main'], { encoding: 'utf8' }),
      /^fenmyr\/boards\/paplan\.json$/m,
      'GitHub still holds the boards',
    );
    assert.ok(!(await names()).some(n => ['Plan', 'Mine', 'Shop'].includes(n)));
  });

  await c.check('a repo the person brought keeps its other files; Fenmyr’s go to the trash', async () => {
    fs.rmSync(trash, { recursive: true, force: true });
    const repo = repoAt('own', { 'README.md': 'mine\n', 'src/app.js': 'app\n' });
    await project('pb', 'Own', repo);
    await ask('Own', /Everything else in .*[\\/]own stays\./);
    assert.strictEqual(await page.locator('#rowMenu [data-m="push"]').count(), 0, 'no remote, nothing to push to');
    await yes('Own');
    assert.ok(fs.existsSync(path.join(repo, 'README.md')) && fs.existsSync(path.join(repo, 'src', 'app.js')));
    assert.ok(fs.existsSync(path.join(repo, '.git')));
    assert.ok(!fs.existsSync(path.join(repo, 'fenmyr')) && !fs.existsSync(path.join(repo, 'prototypes', 'shop')));
    assert.ok(inTrash('fenmyr', 'boards', 'pbplan.json'), 'the repo’s boards are in the trash');
    assert.ok(inTrash('shop', 'index.html'), 'the prototype’s code is in the trash');
    const box = 'Fenmyr boards of Own';
    assert.ok(inTrash(box, 'boards', 'pbmine.json'), 'the board in Not synced is in the trash');
    assert.ok(inTrash(box, 'here', 'pbplan.json'), 'with this computer’s part of the repo board');
    assert.deepStrictEqual(
      fs.readdirSync(path.join(l.data, 'fenmyr', 'boards')).filter(f => f.startsWith('pb')),
      [],
    );
  });

  await c.check('a folder Fenmyr made goes to the trash whole, unless something else is in it', async () => {
    fs.rmSync(trash, { recursive: true, force: true });
    const made = repoAt('made');
    await project('pc', 'Made', made, true);
    await ask('Made', /The folder .*[\\/]made goes too, if nothing else is in it\./);
    await yes('Made');
    assert.ok(!fs.existsSync(made), 'the folder is gone from where it was');
    assert.ok(inTrash('made', '.git') && inTrash('made', 'fenmyr', 'boards', 'pcplan.json'));
    assert.ok(inTrash('Fenmyr boards of Made', 'boards', 'pcmine.json'));

    fs.rmSync(trash, { recursive: true, force: true });
    const kept = repoAt('kept', { 'notes.txt': 'not Fenmyr’s\n' });
    await project('pd', 'Kept', kept, true);
    await ask('Kept', /The folder .*[\\/]kept goes too, if nothing else is in it\./);
    await yes('Kept');
    assert.strictEqual(fs.readFileSync(path.join(kept, 'notes.txt'), 'utf8'), 'not Fenmyr’s\n');
    assert.ok(!fs.existsSync(path.join(kept, 'fenmyr')) && inTrash('fenmyr', 'boards', 'pdplan.json'));
    assert.ok(!inTrash('kept'));
  });
  await c.check('when the repo’s boards can’t go to the trash, the project and its boards stay', async () => {
    fs.rmSync(trash, { recursive: true, force: true });
    const repo = repoAt('stuck');
    await project('pe', 'Stuck', repo);
    await app.evaluate(({ shell }) => {
      const was = shell.trashItem;
      shell.trashItem = async at => {
        if (/[\\/]fenmyr$/.test(at)) throw new Error('no trash here');
        return was(at);
      };
    });
    await ask('Stuck', /Everything else in .*[\\/]stuck stays\./);
    const mark = await saidMark(page);
    await page.click('#rowMenu [data-m="yes"]');
    await heardLine(
      page,
      mark,
      'The project’s boards in its repo couldn’t be moved to the trash, so the project is still here.',
    );
    await quiet(page, { motion: false });
    assert.strictEqual(await head('Stuck').count(), 1);
    assert.ok(fs.existsSync(path.join(repo, 'fenmyr', 'boards', 'peplan.json')));
    assert.ok(fs.existsSync(path.join(l.data, 'fenmyr', 'boards', 'pemine.json')));
    assert.ok((await names()).includes('Plan') && (await names()).includes('Mine'));
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
