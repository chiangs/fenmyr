// The Not synced mark (#518) in the app: a zip of a linked project keeps its Not synced folder marked; in the copy,
// which has no repo, the folder is an ordinary one, on the list, in its menu and on Home; linking the copy adopts it
// with its boards and makes no second. In any project with no repo the marked folder is drawn where it was made, Move to
// offers it as any folder, and renamed or moved into a folder or another project it is unmarked. Reading the library
// folds a second marked folder into the first and unmarks one inside another folder.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Locator } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';
import { dialogsAnswer } from './support/zipKit.ts';
import { exportFrom, importFromHome, saidSaved } from './support/zipUi.ts';

const { work, repo } = freshRepo('fenmyr-notsyncedmark-'),
  copy = freshRepo('fenmyr-notsyncedmark-copy-');
for (const dir of [repo, copy.repo]) {
  execFileSync('git', ['-C', dir, 'config', 'user.name', 'T']);
  execFileSync('git', ['-C', dir, 'config', 'user.email', 't@e.st']);
}
const l = await launch({
  env: { GIT_CONFIG_NOSYSTEM: '1' },
  boards: [
    { id: 'plan', name: 'Plan', folder: 'ns', cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 120 }] },
    {
      id: 'proto',
      name: 'Checkout',
      kind: 'prototype',
      proto: { dir: 'prototypes/checkout', stack: 'html' },
      folder: 'code',
      cards: [],
      wires: [],
      tray: [],
    },
  ],
  open: 'plan',
});
const { page } = l;
const c = checks();
type Row = { id: string; name: string; project?: string; parent?: string; kind?: string; repo?: { path: string } };
const library = (): { projects: Row[]; folders: Row[] } =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'folders.json'), 'utf8'));
const notSynced = () => library().folders.filter(f => f.kind === 'notSynced');
// the row's menu, opened from the row's own place, with any menu before it closed
const menuItems = async (at: string | Locator) => {
  await page.evaluate(() => document.getElementById('rowMenu')?.remove());
  await (typeof at === 'string' ? page.locator(at).first() : at).click({ button: 'right' });
  await page.locator('#rowMenu').waitFor();
  return page.$$eval('#rowMenu [data-m]', els => els.map(e => e.getAttribute('data-m')));
};
const named = (name: string) => ({ hasText: new RegExp(`^${name}$`) });
// a project's row in the board list, its head, and the head of a top folder in it
const projectRow = (project: string) =>
  page.locator('#boards .node.project').filter({ has: page.locator(':scope > .node-head > .fname', named(project)) });
const projectHead = (project: string) => projectRow(project).locator(':scope > .node-head');
const folderHead = (project: string, folder: string) =>
  projectRow(project)
    .locator(':scope > .node-body > .node.folder > .node-head')
    .filter({ has: page.locator('.fname', named(folder)) });
const topFolders = (project: string) =>
  projectRow(project).locator(':scope > .node-body > .node.folder > .node-head .fname').allTextContents();
const atHome = async (where: string) => {
  await page.evaluate(where => window.__fenmyr.openHome(where), where);
  await quiet(page, { motion: false });
};
const linkTo = async (project: string, dir: string) => {
  await l.app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
  }, dir);
  await projectHead(project).click({ button: 'right' });
  await page.click('#rowMenu [data-m="repo"]');
  await page.click('.rl-body [data-a="pick"]');
  await page.locator('.rl-body [data-a="done"]').waitFor();
  await page.click('.rl-body [data-a="done"]');
  await quiet(page, { motion: false });
};
const boardNamesIn = (folder: string) =>
  page.evaluate(async folder => (await window.Fenmyr.list()).filter(b => b.folder === folder).map(b => b.name), folder);
// what a folder row lets the person do: its buttons when pointed at, whether it drags, and its menu
const handles = async (head: Locator) => {
  await head.hover();
  const buttons = await head
      .locator('.f-btn')
      .evaluateAll(els =>
        els.filter(b => b instanceof HTMLElement && b.checkVisibility()).map(b => b.getAttribute('data-a')),
      ),
    drags = await head.evaluate(e => e instanceof HTMLElement && e.draggable),
    menu = await menuItems(head);
  await page.evaluate(() => document.getElementById('rowMenu')?.remove());
  return { buttons, drags, menu: ['ren', 'move', 'del'].filter(m => menu.includes(m)) };
};

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [
        { id: 'ns', name: 'Not synced', project: 'p1', kind: 'notSynced' },
        { id: 'ideas', name: 'Ideas', project: 'p1', open: true },
        { id: 'code', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true },
      ],
      order: {},
    });
    await window.__fenmyr.refreshBoards();
  }, repo);
  await quiet(page, { motion: false });

  let copyNs = '';
  await c.check(
    'a zip of the project keeps Not synced marked, and in the copy, with no repo, it is ordinary',
    async () => {
      const zip = path.join(work, 'acme.zip');
      await dialogsAnswer(l.app, zip, null);
      const dialog = await exportFrom(page, projectHead('Acme').locator('.fname'));
      await dialog.ok();
      await saidSaved(page, 'Acme');
      await importFromHome(l.app, page, zip, 'Acme 2');
      await quiet(page, { motion: false });
      const acme2 = library().projects.find(p => p.name === 'Acme 2')?.id,
        marked = library().folders.filter(f => f.project === acme2 && f.kind === 'notSynced');
      assert.deepStrictEqual(
        marked.map(f => [f.name, f.parent]),
        [['Not synced', undefined]],
      );
      copyNs = marked[0]?.id ?? '';
      assert.deepStrictEqual(await boardNamesIn(copyNs), ['Plan'], 'with the board it held');
      assert.deepStrictEqual(
        await handles(folderHead('Acme 2', 'Not synced')),
        { buttons: ['add', 'ren'], drags: true, menu: ['ren', 'move', 'del'] },
        'it can be renamed, moved and deleted',
      );
      const tile = page
        .locator('#homeGrid .tile.folder')
        .filter({ has: page.locator('.tile-meta b', named('Not synced')) });
      assert.deepStrictEqual(
        [await tile.locator('.f-btn').count(), await tile.evaluate(t => t instanceof HTMLElement && t.draggable)],
        [1, true],
        'and on Home too',
      );
    },
  );

  await c.check('linking the copy adopts its Not synced, with its boards, and makes no second', async () => {
    await linkTo('Acme 2', copy.repo);
    const acme2 = library().projects.find(p => p.name === 'Acme 2');
    assert.ok(acme2?.repo, 'it is linked');
    assert.deepStrictEqual(
      notSynced()
        .filter(f => f.project === acme2.id)
        .map(f => f.id),
      [copyNs],
    );
    assert.deepStrictEqual(await boardNamesIn(copyNs), ['Plan']);
    assert.strictEqual((await topFolders('Acme 2'))[0], 'Not synced', 'first in the project');
    assert.deepStrictEqual(
      await handles(folderHead('Acme 2', 'Not synced')),
      { buttons: ['add'], drags: false, menu: [] },
      'and fixed in its place',
    );
  });

  await c.check(
    'in a project with no repo the marked folder stays where it was made, and renamed or moved it is unmarked',
    async () => {
      await page.evaluate(async () => {
        const lib = await window.Fenmyr.folders();
        if (typeof lib !== 'object' || lib === null || !('projects' in lib) || !Array.isArray(lib.projects)) return;
        if (!('folders' in lib) || !Array.isArray(lib.folders)) return;
        lib.projects.push({ id: 'p3', name: 'Loose ends' }, { id: 'p4', name: 'Spare' }, { id: 'p5', name: 'Extra' });
        lib.folders.push(
          { id: 'x3', name: 'Notes', project: 'p3' },
          { id: 'm3', name: 'Not synced', project: 'p3', kind: 'notSynced' },
          { id: 'm4', name: 'Not synced', project: 'p4', kind: 'notSynced' },
          { id: 'm5', name: 'Not synced', project: 'p5', kind: 'notSynced' },
        );
        await window.Fenmyr.saveFolders(lib);
      });
      await atHome('project:p1');
      await menuItems('#boards .board-row.proto');
      await page.click('#rowMenu [data-m="move"]');
      const offered = await page.$$eval('#rowMenu .mv-row span', els => els.map(e => e.textContent));
      assert.strictEqual(offered.filter(n => n === 'Not synced').length, 3, 'Move to offers the three, as any folder');
      await page.keyboard.press('Escape');
      await atHome('project:p3');
      assert.deepStrictEqual(await topFolders('Loose ends'), ['Notes', 'Not synced'], 'not put first');
      await menuItems(folderHead('Loose ends', 'Not synced'));
      await page.click('#rowMenu [data-m="ren"]');
      await page.keyboard.type('Private');
      await page.keyboard.press('Enter');
      await quiet(page, { motion: false });
      const moveTo = async (project: string, to: string) => {
        await atHome(`project:${project}`);
        const head = page.locator('#boards .node.folder > .node-head').first();
        await menuItems(head);
        await page.click('#rowMenu [data-m="move"]');
        await page.click(`#rowMenu .mv-row[data-to="${to}"]`);
        await quiet(page, { motion: false });
      };
      await moveTo('p4', 'f:x3');
      await moveTo('p5', 'p1');
      const row = (id: string) => {
        const f = library().folders.find(x => x.id === id);
        return [f?.name, f?.project, f?.parent ?? null, f?.kind ?? null];
      };
      assert.deepStrictEqual(['m3', 'm4', 'm5'].map(row), [
        ['Private', 'p3', null, null],
        ['Not synced', 'p3', 'x3', null],
        ['Not synced', 'p1', null, null],
      ]);
      assert.strictEqual(notSynced().filter(f => f.project === 'p1').length, 1, 'Acme keeps its own one');
    },
  );

  await c.check(
    'reading the library folds a second marked folder into the first, and unmarks one inside another',
    async () => {
      await page.evaluate(async other => {
        const lib = await window.Fenmyr.folders();
        if (typeof lib !== 'object' || lib === null || !('projects' in lib) || !Array.isArray(lib.projects)) return;
        if (!('folders' in lib) || !Array.isArray(lib.folders)) return;
        lib.projects.push({ id: 'p6', name: 'Twice', repo: { path: other } });
        lib.folders.push(
          { id: 'a6', name: 'Not synced', project: 'p6', kind: 'notSynced' },
          { id: 'b6', name: 'Not synced', project: 'p6', kind: 'notSynced' },
          { id: 'd6', name: 'Holder', project: 'p6' },
          { id: 'c6', name: 'Not synced', project: 'p6', parent: 'd6', kind: 'notSynced' },
        );
        await window.Fenmyr.saveFolders(lib);
        await window.__fenmyr.refreshBoards();
      }, copy.work);
      await quiet(page, { motion: false });
      const row = (id: string) => {
        const f = library().folders.find(x => x.id === id);
        return [f?.parent ?? null, f?.kind ?? null];
      };
      assert.deepStrictEqual(['a6', 'b6', 'c6'].map(row), [
        [null, 'notSynced'],
        ['a6', null],
        ['d6', null],
      ]);
    },
  );
} finally {
  await l.close();
  c.done();
  fs.rmSync(work, { recursive: true, force: true });
  fs.rmSync(copy.work, { recursive: true, force: true });
}
