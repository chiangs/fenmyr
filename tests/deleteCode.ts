// Deleting a prototype moves its code to the trash with its board (#952), and Myra offers to commit the removal. A folder
// another board uses stays, a trash that fails keeps the board, and a deleted project leaves the rest of its repo alone.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype, showBoards } from './support/prototype.ts';
import { quiet, still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-delete-code-');
const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
git('config', 'user.name', 'T');
git('config', 'user.email', 't@e.st');
git('remote', 'add', 'origin', 'https://github.com/acme/shop.git');
const trash = path.join(work, 'trash');
fs.mkdirSync(trash);

const l = await launch();
const { app, page } = l;
// the computer's own trash is left out of it: what is trashed lands in a folder the test can read
const trashWorks = (works: boolean) =>
  app.evaluate(
    ({ shell }, { trash, works }) => {
      shell.trashItem = async at => {
        if (!works) throw new Error('no trash here');
        process.getBuiltinModule('node:fs').renameSync(at, `${trash}/${at.split(/[\\/]/).pop()}`);
      };
    },
    { trash, works },
  );

const inRepo = (dir: string) => fs.existsSync(path.join(repo, 'prototypes', dir));
const inTrash = (dir: string) => fs.existsSync(path.join(trash, dir, 'index.html'));
const names = () => page.evaluate(async () => (await window.Fenmyr.list()).map(b => b.name));
const said = () => page.evaluate(() => document.getElementById('mcList')?.textContent ?? '');

async function addPrototype(id: string, name: string, dir?: string) {
  await page.evaluate(
    async ({ root, id, name, dir }) => {
      const proto = dir
        ? { dir, stack: 'react' as const }
        : await window.Fenmyr.protoCreate({ root, name, stack: 'react' });
      await window.Fenmyr.save({ id, name, folder: 'pf', kind: 'prototype', proto, cards: [], wires: [], tray: [] });
      await window.__fenmyr.refreshBoards();
    },
    { root: repo, id, name, dir },
  );
}
const board = (name: string) => page.locator('#boards .board-row', { hasText: new RegExp(`^${name}$`) }).first();
/** Opens the question on a row, and answers it once its words match. */
async function remove(row: ReturnType<typeof board>, words: RegExp) {
  await showBoards(page);
  await row.click({ button: 'right' });
  await page.click('#rowMenu [data-m="del"]');
  await page.locator('#rowMenu .rm-sub', { hasText: words }).waitFor();
  // the menu widens as it turns into the question, and the lag run holds that back, so the press waits for it to land
  await still(page);
  await page.click('#rowMenu [data-m="yes"]');
  await quiet(page, { motion: false });
}

const c = checks();
try {
  await trashWorks(true);
  await openPrototype(page, repo);
  await addPrototype('p2', 'Receipt');
  await addPrototype('p3', 'Basket');
  git('add', '-A');
  git('commit', '-qm', 'start');

  await c.check('the code goes to the trash with the board, and one tap commits the removal', async () => {
    await remove(board('Receipt'), /the code in acme\/prototypes\/receipt moves to the trash/);
    assert(!(await names()).includes('Receipt'));
    assert(!inRepo('receipt') && inTrash('receipt'));
    fs.writeFileSync(path.join(repo, 'prototypes/design.md'), 'changed meanwhile\n');
    const commit = page.locator('#mcList button', { hasText: /^Commit$/ });
    await commit.waitFor();
    assert.match(await said(), /Commit the removal of acme\/prototypes\/receipt to main\? Message: “Remove Receipt”/);
    await commit.click();
    await page.locator('#mcList', { hasText: 'The removal is in the history now' }).waitFor();
    assert.equal(git('log', '-1', '--format=%s'), 'Remove Receipt');
    assert(
      git('show', '--name-only', '--format=')
        .split('\n')
        .every(f => f.startsWith('prototypes/receipt/')),
    );
    // the board copies in fenmyr/ wait for the project's commit
    assert.equal(git('status', '--porcelain', '--', 'prototypes'), 'M prototypes/design.md');
    const found = await page.evaluate(root => window.Fenmyr.protoFind({ root }), repo);
    assert.deepEqual(found.map(f => f.dir).sort(), ['prototypes/basket', 'prototypes/checkout-flow']);
  });

  await c.check('removing it twice is fine, and only a prototype’s folder can go', async () => {
    const again = await page.evaluate(
      root => window.Fenmyr.protoRemove({ root, dir: 'prototypes/receipt' }).then(r => r.kind),
      repo,
    );
    assert.equal(again, 'gone');
    const wrong = await page.evaluate(
      root =>
        window.Fenmyr.protoRemove({ root, dir: 'prototypes' }).then(
          () => '',
          e => String(e.code),
        ),
      repo,
    );
    assert.equal(wrong, 'bad-args');
    assert(inRepo('basket'));
  });

  await c.check('code git never had goes without a question about committing', async () => {
    await addPrototype('p4', 'Draft');
    await remove(board('Draft'), /prototypes\/draft moves to the trash/);
    assert(!inRepo('draft') && inTrash('draft'));
    assert.doesNotMatch(await said(), /prototypes\/draft/);
  });

  await c.check('a folder another board uses stays until the last of them goes', async () => {
    await addPrototype('p5', 'Basket twin', 'prototypes/basket');
    await remove(board('Basket twin'), /^This can’t be undone\. Code that another board uses stays\.$/);
    assert(!(await names()).includes('Basket twin'));
    assert(inRepo('basket'));
  });

  await c.check('when the trash fails, the board and its code stay and she says why', async () => {
    await trashWorks(false);
    await remove(board('Basket'), /prototypes\/basket moves to the trash/);
    await trashWorks(true);
    assert((await names()).includes('Basket'));
    assert(inRepo('basket'));
    assert.match(await said(), /prototypes\/basket couldn’t be moved to the trash, so its board is still here/);
  });

  await c.check('a board whose repo has gone can still be deleted', async () => {
    // Windows lets nobody move a folder while the app watches one inside it, so it can't go from under the app like this
    if (process.platform === 'win32') return;
    await addPrototype('p6', 'Lost');
    fs.renameSync(repo, `${repo}-away`);
    await remove(board('Lost'), /prototypes\/lost moves to the trash/);
    fs.renameSync(`${repo}-away`, repo);
    assert(!(await names()).includes('Lost'));
  });

  await c.check(
    'a deleted project leaves its repo and commits nothing, and the question names the copy on GitHub',
    async () => {
      fs.writeFileSync(path.join(repo, 'README.md'), 'mine\n');
      const head = git('rev-parse', 'HEAD');
      await remove(
        page.locator('#boards .node.project > .node-head'),
        /^Its boards and the code of its 2 prototypes move to the trash\. Everything else in .*[\\/]acme stays\. Its commits and \d+ changed files aren’t pushed yet\. A copy may still be on GitHub at acme\/shop/,
      );
      assert(!inRepo('basket') && !inRepo('checkout-flow'));
      assert(inTrash('basket') && inTrash('checkout-flow'));
      assert.equal(fs.readFileSync(path.join(repo, 'README.md'), 'utf8'), 'mine\n');
      assert(fs.existsSync(path.join(repo, 'prototypes/package.json')));
      assert.equal(git('rev-parse', 'HEAD'), head);
      assert.match(git('remote', '-v'), /acme\/shop/);
      const lib = JSON.stringify(await page.evaluate(() => window.Fenmyr.folders()));
      assert.doesNotMatch(lib, /"p1"/);
    },
  );
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
