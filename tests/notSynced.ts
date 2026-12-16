// A linked project's Not synced folder (#518), in the app: linking makes it, first in the project in the board list and
// on Home; it keeps its name and its place, so pointing at it shows only + with its whole name, and its menu has no
// Rename, Move to or Delete; a plain board and a folder go in, a prototype board is refused with the reason and Move to
// doesn't offer it; a folder dropped on the project leaves it first; and reading the library gives a project linked
// without one its folder, and never a second.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-notsynced-');
const l = await launch({
  env: { GIT_CONFIG_NOSYSTEM: '1' },
  boards: [
    { id: 'plan', name: 'Plan', folder: 'ideas', cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 120 }] },
  ],
  open: 'plan',
});
const { page } = l;
const c = checks();
type Row = { id: string; name: string; project?: string; parent?: string; kind?: string };
const library = (): { folders: Row[] } =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'folders.json'), 'utf8'));
const notSynced = () => library().folders.filter(f => f.kind === 'notSynced');
const nsId = () => notSynced()[0]?.id ?? '';
const NS_HEAD = '#boards .node.folder.not-synced > .node-head';
// the top folders of the project in the board list, in order
const sidebarFolders = () =>
  page.$$eval('#boards .node.project > .node-body > .node.folder > .node-head .fname', els =>
    els.map(e => e.textContent),
  );
// a drop from the board list, as the browser sends one: what is dragged rides in the drag's data
const drop = async (selector: string, kind: 'board' | 'folder', id: string) => {
  await page.evaluate(
    ({ selector, kind, id }) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`nothing at ${selector}`);
      const dataTransfer = new DataTransfer();
      dataTransfer.setData(`fenmyr/${kind}`, id);
      for (const type of ['dragover', 'drop'])
        el.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
    },
    { selector, kind, id },
  );
  await quiet(page, { motion: false });
};
const folderOf = (id: string) => page.evaluate(async id => (await window.Fenmyr.load(id))?.folder ?? null, id);
// the row's menu, opened from the row's own place, with any menu before it closed
const menuItems = async (selector: string) => {
  await page.evaluate(() => document.getElementById('rowMenu')?.remove());
  await page.locator(selector).first().click({ button: 'right' });
  await page.locator('#rowMenu').waitFor();
  return page.$$eval('#rowMenu [data-m]', els => els.map(e => e.getAttribute('data-m')));
};

try {
  await page.evaluate(async () => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true }],
      folders: [
        { id: 'ideas', name: 'Ideas', project: 'p1', open: true },
        { id: 'older', name: 'Older', project: 'p1', parent: 'ideas', open: true },
      ],
      order: {},
    });
    await window.__fenmyr.refreshBoards();
  });
  await l.app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
  }, repo);
  execFileSync('git', ['-C', repo, 'config', 'user.name', 'T']);
  execFileSync('git', ['-C', repo, 'config', 'user.email', 't@e.st']);

  await c.check('linking makes Not synced, first in the project in the board list', async () => {
    assert.strictEqual(notSynced().length, 0, 'an unlinked project has none');
    await page.locator('#boards .node.project > .node-head').click({ button: 'right' });
    await page.click('#rowMenu [data-m="repo"]');
    await page.click('.rl-body [data-a="pick"]');
    await page.locator('.rl-body [data-a="done"]').waitFor();
    await page.click('.rl-body [data-a="done"]');
    await quiet(page, { motion: false });
    assert.deepStrictEqual(
      notSynced().map(f => [f.name, f.project, f.parent]),
      [['Not synced', 'p1', undefined]],
    );
    assert.deepStrictEqual(await sidebarFolders(), ['Not synced', 'Ideas', 'Prototypes']);
  });

  await c.check('pointing at it shows only +, and its whole name', async () => {
    await page.hover(NS_HEAD);
    const seen = await page.evaluate(head => {
      const el = document.querySelector(head),
        name = el?.querySelector<HTMLElement>('.fname');
      return {
        buttons: [...(el?.querySelectorAll<HTMLElement>('.f-btn') ?? [])]
          .filter(b => b.checkVisibility())
          .map(b => b.dataset.a),
        cut: name ? name.scrollWidth > name.clientWidth : true,
      };
    }, NS_HEAD);
    assert.deepStrictEqual(seen, { buttons: ['add'], cut: false });
  });

  await c.check(
    'it keeps its name and its place: no double-click rename, no drag, no Rename, Move to or Delete',
    async () => {
      await page.dblclick(`${NS_HEAD} .fname`);
      assert.strictEqual(await page.$eval(`${NS_HEAD} .fname`, e => e.getAttribute('contenteditable')), null);
      assert.strictEqual(await page.$eval(NS_HEAD, e => e instanceof HTMLElement && e.draggable), false);
      const items = await menuItems(NS_HEAD);
      for (const gone of ['ren', 'move', 'del']) assert(!items.includes(gone), `${gone} in ${items}`);
      assert(items.includes('dup'), 'Duplicate stays');
      await page.keyboard.press('Escape');
    },
  );

  await c.check('on Home it is first, with no rename button, and can’t be dragged', async () => {
    await page.evaluate(() => window.__fenmyr.openHome('project:p1'));
    await quiet(page, { motion: false });
    const tiles = await page.$$eval('#homeGrid .tile.folder', els =>
      els.map(t => ({
        name: t.querySelector('.tile-meta b')?.textContent,
        buttons: t.querySelectorAll('.f-btn').length,
        drags: t instanceof HTMLElement && t.draggable,
      })),
    );
    assert.deepStrictEqual(tiles[0], { name: 'Not synced', buttons: 0, drags: false });
    assert.deepStrictEqual(
      tiles.slice(1).map(t => [t.name, t.buttons, t.drags]),
      [
        ['Ideas', 1, true],
        ['Prototypes', 1, true],
      ],
    );
    const items = await menuItems('#homeGrid .tile.folder.not-synced');
    assert(!items.includes('ren') && !items.includes('move') && !items.includes('del'), String(items));
    await page.evaluate(() => document.getElementById('rowMenu')?.remove());
    await page.click('#homeClose');
    await quiet(page, { motion: false });
  });

  await c.check('a plain board and a folder go in', async () => {
    await drop(NS_HEAD, 'board', 'plan');
    assert.strictEqual(await folderOf('plan'), nsId());
    await drop(NS_HEAD, 'folder', 'older');
    assert.strictEqual(library().folders.find(f => f.id === 'older')?.parent, nsId());
  });

  await c.check('a prototype board is refused with the reason, and Move to doesn’t offer it', async () => {
    const code = library().folders.find(f => f.kind === 'prototyping')?.id ?? '';
    await page.evaluate(async code => {
      await window.Fenmyr.save({
        id: 'proto',
        name: 'Checkout',
        kind: 'prototype',
        proto: { dir: 'prototypes/checkout', stack: 'html' },
        folder: code,
        cards: [],
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
    }, code);
    await drop(NS_HEAD, 'board', 'proto');
    assert.strictEqual(await folderOf('proto'), code, 'it stays where it was');
    const said = await page.evaluate(() => window.__fenmyr.said().map(m => m.text));
    assert(said.includes('Prototype boards stay in the repo, so their builds can be undone.'), said.join(' | '));
    await menuItems('#boards .board-row.proto');
    await page.click('#rowMenu [data-m="move"]');
    const offered = await page.$$eval('#rowMenu .mv-row span', els => els.map(e => e.textContent));
    assert(!offered.includes('Not synced') && !offered.includes('Older'), offered.join(', '));
    assert(offered.includes('Ideas'), 'other folders are offered');
    await page.keyboard.press('Escape');
  });

  await c.check('a folder dropped on the project leaves Not synced first', async () => {
    await drop('#boards .node.project > .node-head', 'folder', 'older');
    assert.strictEqual(library().folders.find(f => f.id === 'older')?.parent, undefined, 'it went to the top');
    assert.deepStrictEqual(await sidebarFolders(), ['Not synced', 'Ideas', 'Older', 'Prototypes']);
  });

  await c.check(
    'reading the library gives a project linked without one its Not synced, and twice makes no second',
    async () => {
      const id = nsId(),
        other = path.join(work, 'garden');
      fs.mkdirSync(other);
      // a project linked by a build before Not synced, or on another computer
      await page.evaluate(async other => {
        const lib = await window.Fenmyr.folders();
        if (typeof lib !== 'object' || lib === null || !('projects' in lib) || !Array.isArray(lib.projects)) return;
        lib.projects.push({ id: 'p2', name: 'Garden', repo: { path: other } });
        await window.Fenmyr.saveFolders(lib);
      }, other);
      for (let i = 0; i < 2; i++) {
        await page.reload();
        await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#boards .node.folder'));
        await quiet(page, { motion: false });
      }
      assert.deepStrictEqual(
        notSynced().map(f => [f.project, f.name]),
        [
          ['p1', 'Not synced'],
          ['p2', 'Not synced'],
        ],
      );
      assert.strictEqual(nsId(), id, 'the one it had stays');
      assert.strictEqual((await sidebarFolders())[0], 'Not synced');
    },
  );
} finally {
  await l.close();
  c.done();
  fs.rmSync(work, { recursive: true, force: true });
}
