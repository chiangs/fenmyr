// Unlinking a project from its repo (#518), from the Repo… dialog. The question says the boards move back and the
// prototypes' code stays. Afterwards the boards open from Fenmyr's folder, the repo's fenmyr/ folder is gone from disk,
// the prototypes' code is still there, and Not synced is gone when it was empty, or kept as an ordinary folder with its
// boards when it wasn't.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Card } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-unlink-page-')));
const repoAt = (name: string) => {
  const dir = path.join(work, name);
  fs.mkdirSync(dir);
  for (const args of [
    ['init', '-q', '-b', 'main'],
    ['config', 'user.name', 'T'],
    ['config', 'user.email', 't@e.st'],
  ])
    execFileSync('git', ['-C', dir, ...args]);
  return dir;
};
const acme = repoAt('acme'),
  bare = repoAt('bare');

const note: Card = { id: 'n', type: 'note', x: 100, y: 100, w: 200, h: 120, body: 'Back home' };
const l = await launch();
const { page } = l;
const data = path.join(l.data, 'fenmyr');
type Lib = { projects: { id: string; repo?: unknown }[]; folders: { id: string; name: string; kind?: string }[] };
const library = (): Lib => JSON.parse(fs.readFileSync(path.join(data, 'folders.json'), 'utf8'));

await page.evaluate(
  async ({ acme, bare, note }) => {
    await window.Fenmyr.saveFolders({
      projects: [
        { id: 'pa', name: 'Acme', open: true, repo: { path: acme } },
        { id: 'pb', name: 'Bare', open: true, repo: { path: bare } },
      ],
      folders: [
        { id: 'ans', name: 'Not synced', project: 'pa', kind: 'notSynced', open: true },
        { id: 'af', name: 'Ideas', project: 'pa', open: true },
        { id: 'apf', name: 'Prototypes', project: 'pa', kind: 'prototyping', open: true },
        { id: 'bns', name: 'Not synced', project: 'pb', kind: 'notSynced', open: true },
        { id: 'bf', name: 'Ideas', project: 'pb', open: true },
      ],
      order: {},
    });
    const empty = { cards: [], wires: [], tray: [] };
    await window.Fenmyr.save({ id: 'plan', name: 'Plan', folder: 'af', ...empty, cards: [note] });
    await window.Fenmyr.save({ id: 'mine', name: 'Mine', folder: 'ans', ...empty });
    const proto = await window.Fenmyr.protoCreate({ root: acme, name: 'Shop', stack: 'html' });
    await window.Fenmyr.save({ id: 'shop', name: 'Shop', folder: 'apf', kind: 'prototype', proto, ...empty });
    await window.Fenmyr.save({ id: 'other', name: 'Other', folder: 'bf', ...empty });
    await window.__fenmyr.refreshBoards();
  },
  { acme, bare, note },
);
assert.ok(fs.existsSync(path.join(acme, 'fenmyr', 'boards', 'plan.json')), 'the board starts in the repo');

const screen = () => page.locator('.rl-body');
async function unlink(name: string) {
  await quiet(page, { motion: false });
  await page
    .locator('#boards .node.project > .node-head', {
      has: page.locator('.fname', { hasText: new RegExp(`^${name}$`) }),
    })
    .click({ button: 'right' });
  await page.click('#rowMenu [data-m="repo"]');
  await page.click('.rl-body [data-a="unlink"]');
  await page.locator('.rl-body [data-a="unlinkYes"]').waitFor();
  const words = await screen().innerText();
  await page.click('.rl-body [data-a="unlinkYes"]');
  await screen().waitFor({ state: 'detached' });
  await quiet(page, { motion: false });
  return words;
}
const c = checks();
try {
  await c.check('the question says the boards move back and the prototypes’ code stays', async () => {
    const words = await unlink('Acme');
    assert.match(
      words,
      new RegExp(
        `^Unlink this project from its repo\\? Its boards move back to Fenmyr’s folder\\. The prototypes’ code stays in ${acme}\\.`,
      ),
    );
    assert.strictEqual(library().projects.find(p => p.id === 'pa')?.repo, undefined);
  });

  await c.check('the boards open from Fenmyr’s folder, and the repo keeps only the prototypes’ code', async () => {
    for (const id of ['plan', 'mine', 'shop']) assert.ok(fs.existsSync(path.join(data, 'boards', `${id}.json`)), id);
    assert.ok(!fs.existsSync(path.join(acme, 'fenmyr')), 'fenmyr/ is gone from the repo');
    assert.ok(fs.existsSync(path.join(acme, 'prototypes', 'shop', 'index.html')), 'the code stays');
    await page.evaluate(() => window.__fenmyr.openBoard('plan'));
    await page.locator('#cards [data-id="n"]', { hasText: 'Back home' }).waitFor();
  });

  await c.check('Not synced with boards in it stays, as an ordinary folder with its mark', async () => {
    assert.deepStrictEqual(
      library().folders.find(f => f.id === 'ans'),
      { id: 'ans', name: 'Not synced', project: 'pa', kind: 'notSynced', notSynced: true, open: true },
    );
    await page.evaluate(() => window.__fenmyr.openHome('project:pa'));
    const row = page.locator('#boards .node.folder:not(.not-synced)', {
      has: page.locator('.fname', { hasText: /^Not synced$/ }),
    });
    await row.waitFor();
    assert.strictEqual(await row.locator('.node-head .f-btn[data-a="ren"]').count(), 1, 'it can be renamed');
  });

  await c.check('an empty Not synced goes', async () => {
    await page.evaluate(() => window.__fenmyr.openHome('all'));
    await unlink('Bare');
    assert.ok(!library().folders.some(f => f.id === 'bns'));
    assert.ok(library().folders.some(f => f.id === 'bf'));
    assert.ok(fs.existsSync(path.join(data, 'boards', 'other.json')) && !fs.existsSync(path.join(bare, 'fenmyr')));
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
