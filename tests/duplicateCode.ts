// Duplicate on a prototype board copies its code too (#952): two boards on one folder would build over each other.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Locator } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype, showBoards } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-duplicate-');
const l = await launch();
const { page } = l;

async function duplicate(row: Locator) {
  await showBoards(page);
  await row.first().click({ button: 'right' });
  await page.click('#rowMenu [data-m="dup"]');
  await quiet(page, { motion: false });
}
const prototypes = () =>
  page.evaluate(async () =>
    (await window.Fenmyr.list()).flatMap(b =>
      b.kind === 'prototype' ? [{ name: b.name, dir: b.dir, folder: b.folder }] : [],
    ),
  );
const dirOf = async (name: string) => (await prototypes()).find(b => b.name === name)?.dir ?? `no board ${name}`;
const page1 = (dir: string) => path.join(repo, dir, 'src/App.tsx');

const said = () => page.evaluate(() => document.getElementById('mcList')?.textContent ?? '');

const c = checks();
try {
  await openPrototype(page, repo);
  await quiet(page, { motion: false });
  fs.writeFileSync(page1('prototypes/checkout-flow'), 'the original');

  await c.check('a duplicated prototype has its own folder, with the same code', async () => {
    await duplicate(page.locator('#boards .board-row'));
    const dir = await dirOf('Checkout flow copy');
    assert.equal(dir, 'prototypes/checkout-flow-2');
    assert.equal(fs.readFileSync(page1(dir), 'utf8'), 'the original');
    fs.writeFileSync(page1(dir), 'changed in the copy');
    assert.equal(fs.readFileSync(page1('prototypes/checkout-flow'), 'utf8'), 'the original');
  });

  await c.check('a duplicated prototyping folder is one too, and each board in it has its own code', async () => {
    await duplicate(page.locator('#boards .node.folder.proto .node-head'));
    const folder = await page.evaluate(async () => {
      const lib: unknown = await window.Fenmyr.folders();
      return JSON.stringify(lib);
    });
    const copy = JSON.parse(folder).folders.find((f: { name: string }) => f.name === 'Prototypes copy');
    assert.equal(copy?.kind, 'prototyping');
    const all = await prototypes();
    assert.equal(all.filter(b => b.folder === copy.id).length, 2);
    assert.equal(new Set(all.map(b => b.dir)).size, 4, `four boards, four folders: ${JSON.stringify(all)}`);
  });

  await c.check('a duplicated project has no repo, so its prototypes take no code and she says so', async () => {
    const folders = fs.readdirSync(path.join(repo, 'prototypes')).length;
    await duplicate(page.locator('#boards .node.project > .node-head'));
    assert.equal(fs.readdirSync(path.join(repo, 'prototypes')).length, folders);
    assert.match(await said(), /came without their code, which stays in “Acme”/);
  });

  await c.check('when the code can’t be copied, no board is made and she says why', async () => {
    const before = (await prototypes()).length;
    fs.rmSync(path.join(repo, 'prototypes/checkout-flow'), { recursive: true });
    await duplicate(page.locator('#boards .board-row', { hasText: /^Checkout flow$/ }));
    assert.equal((await prototypes()).length, before);
    assert.match(
      await page.evaluate(() => document.getElementById('mcList')?.textContent ?? ''),
      /isn't in prototypes/,
    );
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
