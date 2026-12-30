// Getting a repo this computer already has part of. One a project here is linked to isn't copied again: the dialog offers
// to open that project, whoever linked it and however the address is written. One whose boards are here in another
// project, as after an unlink, is copied but never linked to a second project, which would take those boards out of the
// repo: the dialog offers to link their own project to the copy, which asks first about a board in Not synced. The new
// project is made in neither.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { ghStandIn } from './support/ghStandIn.ts';
import { projectRepo, repoDialog } from './support/githubProjects.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-here-')));
const bin = path.join(work, 'bin'),
  github = path.join(work, 'github'),
  byHand = path.join(work, 'by-hand');
projectRepo(github, 'ann', 'acme', { boards: { plan: 'Plan' }, folder: 'ideas' });
projectRepo(github, 'ann', 'loose', { boards: { stray: 'Stray' }, folder: 'gone' });
// repos this computer has only part of, or has where a link would drop it from the repo
projectRepo(github, 'ann', 'split', { boards: { s1: 'One', s2: 'Two' }, folder: 'sf' });
projectRepo(github, 'ann', 'kept', { boards: { k1: 'Kept' }, folder: 'kf' });
projectRepo(github, 'ann', 'more', { boards: { m1: 'More' }, folder: 'mf', prototyping: true });
projectRepo(github, 'ann', 'inside', { boards: { i1: 'In' }, folder: 'if' });
projectRepo(github, 'ann', 'both', { boards: { b1: 'One', b2: 'Two' }, folder: 'bf' });
projectRepo(github, 'ann', 'halves', { boards: { h1: 'Half' }, folder: 'hf', prototyping: true });
fs.mkdirSync(byHand);
execFileSync('git', ['-C', byHand, 'init', '-q', '-b', 'main']);
execFileSync('git', ['-C', byHand, 'remote', 'add', 'origin', 'git@github.com:Ann/Hand.git']);
const l = await launch({
  env: {
    ...ghStandIn(bin, github, 'ann', [
      { owner: 'ann', name: 'acme', private: true },
      { owner: 'ann', name: 'hand', private: true },
      ...['loose', 'split', 'kept', 'more', 'inside', 'both', 'halves'].map(name => ({
        owner: 'ann',
        name,
        private: true,
      })),
    ]),
    GIT_CONFIG_NOSYSTEM: '1',
  },
});
const { page } = l;
const r = repoDialog(l);
const c = checks({
  progress: true,
  after: () => page.evaluate(() => document.querySelector('.tdlg-wrap')?.remove()),
});
const names = () =>
  r
    .library()
    .projects.map(p => p.name)
    .sort();

try {
  await page.evaluate(async root => {
    await window.Fenmyr.saveFolders({
      projects: [
        { id: 'p1', name: 'Acme', open: true },
        { id: 'p2', name: 'By hand', open: true, repo: { path: root } },
        { id: 'p3', name: 'Third', open: true },
      ],
      folders: [
        { id: 'ideas', name: 'Ideas', project: 'p1', open: true },
        { id: 'sf', name: 'Split', project: 'p3', open: true },
        { id: 'kf', name: 'Kept', project: 'p3', open: true },
        { id: 'ns', name: 'Not synced', project: 'p3', kind: 'notSynced', open: true },
        { id: 'mf', name: 'More', project: 'p3', open: true },
        { id: 'if', name: 'Inside', project: 'p3', parent: 'ns', open: true },
        { id: 'bf', name: 'Both', project: 'p3', open: true },
        { id: 'hf', name: 'Half', project: 'p1', open: true },
        { id: 'hf-code', name: 'Half code', project: 'p3', kind: 'prototyping', open: true },
        { id: 'hns', name: 'Not synced', project: 'p2', kind: 'notSynced', open: true },
        { id: 'hcode', name: 'Code', project: 'p2', kind: 'prototyping', open: true },
      ],
      order: { ideas: ['plan'] },
    });
    const placed: [string, string][] = [
      ['s1', 'sf'],
      ['s2', 'ideas'],
      ['k1', 'ns'],
      ['m1', 'mf'],
      ['b1', 'bf'],
      ['b2', 'hns'],
    ];
    for (const [id, folder] of placed)
      await window.Fenmyr.save({ id, name: id, folder, cards: [], wires: [], tray: [] });
    await window.Fenmyr.save({ id: 'plan', name: 'Plan', folder: 'ideas', cards: [], wires: [], tray: [] });
    await window.Fenmyr.save({ id: 'stray', name: 'Stray', cards: [], wires: [], tray: [] });
    await window.__fenmyr.refreshBoards();
  }, byHand);

  await c.check('boards in two projects are never linked, and none leaves the copy', async () => {
    for (const [repo, where] of [
      ['split', '“Acme” and “Third”'],
      ['both', '“By hand” and “Third”, and a board can’t be in two projects'],
    ] as const) {
      await r.fromGitHub();
      await r.sees(/ann\/acme/);
      await r.choose(`ann/${repo}`);
      await r.sees(new RegExp(`from ann\\/${repo} are already on this computer, in ${where}`));
      assert.match(await r.screen(), /Anything you changed in them here is lost/);
      assert.strictEqual(await page.locator('.rl-body [data-a="linkHolder"]').count(), 0, `${repo}: no link offered`);
      await r.press('done');
      await r.closed();
      const waiting = execFileSync('git', ['-C', r.copyAt(repo), 'status', '--porcelain']).toString();
      assert.strictEqual(waiting, '', `${repo}: the copy is as GitHub has it`);
    }
    assert.deepStrictEqual(names(), ['Acme', 'By hand', 'Third']);
  });

  await c.check(
    'a folder in Not synced that the repo has a board in stops the link, and names the folder',
    async () => {
      await r.fromGitHub();
      await r.sees(/ann\/acme/);
      await r.choose('ann/inside');
      await r.sees(/“Third” already has boards or folders from ann\/inside/);
      await r.press('linkHolder');
      await r.sees(
        /The repo has boards in the folder Inside that aren’t on this computer yet, and here it is in Not synced/,
      );
      await r.press('done');
      await r.closed();
      assert.strictEqual(r.project('Third')?.repo, undefined);
      const waiting = execFileSync('git', ['-C', r.copyAt('inside'), 'status', '--porcelain']).toString();
      assert.strictEqual(waiting, '', 'the copy is as GitHub has it');
    },
  );

  await c.check('a board in Not synced is asked about before the link, and Back leaves both as they were', async () => {
    await r.fromGitHub();
    await r.sees(/ann\/acme/);
    await r.choose('ann/kept');
    await r.sees(/“Third” already has boards or folders from ann\/kept/);
    await r.press('linkHolder');
    await r.sees(/The repo has the board k1, which is in Not synced here/);
    await r.press('back');
    await r.sees(/Made it on another computer\?/);
    await r.press('done');
    await r.closed();
    assert.strictEqual(r.project('Third')?.repo, undefined);
    const waiting = execFileSync('git', ['-C', r.copyAt('kept'), 'status', '--porcelain']).toString();
    assert.strictEqual(waiting, '', 'the copy is as GitHub has it');
  });

  await c.check(
    'a project that has one of the folders itself can’t give the copy to the one with the rest',
    async () => {
      await page.click('#boards .node.project:has(.node-head:has-text("Third")) .node-head', { button: 'right' });
      await page.click('#rowMenu [data-m="repo"]');
      await page.click('.rl-body [data-a="fromGitHub"]');
      await r.sees(/ann\/halves/);
      await r.choose('ann/halves');
      await r.sees(/already on this computer, in “Acme” and “Third”, and a board can’t be in two projects/);
      assert.strictEqual(await page.locator('.rl-body [data-a="linkHolder"]').count(), 0);
      await r.press('done');
      await r.closed();
    },
  );

  await c.check('a link that can’t be saved is not made later, and closing says where the copy is', async () => {
    await page.evaluate(() => {
      const real = window.Fenmyr.saveFolders;
      window.Fenmyr.saveFolders = async () => {
        window.Fenmyr.saveFolders = real;
        throw new Error('ENOSPC: no space left on device');
      };
    });
    await r.fromGitHub();
    await r.sees(/ann\/acme/);
    await r.choose('ann/acme');
    await r.sees(/What changed here and what changed on GitHub are merged/);
    await r.press('linkHolder');
    await r.sees(/ENOSPC/);
    await r.press('done');
    await r.closed();
    assert.match(await r.said(), /The copy of ann\/acme is still in/);
    await page.evaluate(() => document.getElementById('newFolder')?.click());
    await quiet(page, { motion: false });
    assert.strictEqual(r.project('Acme')?.repo, undefined, 'the next save has no link to write');
    fs.rmSync(r.copyAt('acme'), { recursive: true });
  });

  await c.check('a repo whose boards are here in another project is linked to that one, not to a new one', async () => {
    await r.fromGitHub();
    await r.sees(/ann\/acme/);
    await r.choose('ann/acme');
    await r.sees(/“Acme” already has boards or folders from ann\/acme/);
    assert.deepStrictEqual(names(), ['Acme', 'By hand', 'Third'], 'no project is made');
    await r.press('linkHolder');
    await r.sees(/Online copy/);
    await r.press('done');
    await r.closed();
    assert.strictEqual(r.project('Acme')?.repo?.path, r.copyAt('acme'));
    assert.deepStrictEqual(names(), ['Acme', 'By hand', 'Third']);
    assert.deepStrictEqual(
      (await r.boards()).filter(b => b.id === 'plan').map(b => b.folder),
      ['ideas'],
    );
    const waiting = execFileSync('git', ['-C', r.copyAt('acme'), 'status', '--porcelain', '--', 'fenmyr/boards']);
    assert.doesNotMatch(waiting.toString(), /^ ?D/m, 'and git has no board waiting to be removed');
  });

  await c.check('a repo a project is linked to is opened, not copied again, from the list and by address', async () => {
    const copies = r.copies();
    for (const [how, project] of [
      ['ann/acme', 'Acme'],
      ['https://github.com/ANN/acme.git', 'Acme'],
      ['ann/hand', 'By hand'],
    ] as const) {
      await r.fromGitHub();
      await r.sees(/ann\/acme/);
      await (how.startsWith('https') ? r.type(how) : r.choose(how));
      await r.sees(new RegExp(`“${project}” is already linked to`));
      await r.press('back');
      await r.sees(/ann\/hand/);
      await (how.startsWith('https') ? r.type(how) : r.choose(how));
      await r.sees(new RegExp(`“${project}” is already linked to`));
      await r.press('openHolder');
      await r.closed();
      assert.deepStrictEqual([(await r.at()).home, (await r.at()).title], [true, project], how);
    }
    assert.deepStrictEqual([r.copies(), names()], [copies, ['Acme', 'By hand', 'Third']]);
  });

  await c.check('+ Board never puts an ordinary board in a prototyping folder', async () => {
    await r.fromGitHub();
    await r.sees(/ann\/hand/);
    await r.choose('ann/hand');
    await r.sees(/“By hand” is already linked to/);
    await r.press('openHolder');
    await r.closed();
    await page.evaluate(() => document.getElementById('newBoard')?.click());
    await quiet(page, { motion: false });
    assert.strictEqual(await page.evaluate(() => window.__fenmyr.curBoard()?.folder), 'hns');
  });

  await c.check('a project without all of the repo’s folders takes the copy', async () => {
    await r.fromGitHub();
    await r.sees(/ann\/more/);
    await r.choose('ann/more');
    await r.sees(/“Third” already has boards or folders from ann\/more/);
    await r.press('linkHolder');
    await r.sees(/Online copy/);
    await r.press('done');
    await r.closed();
    assert.strictEqual(r.project('Third')?.repo?.path, r.copyAt('more'));
    // the repo's prototyping folder and the project's own become one
    const code = r.library().folders.filter(f => f.project === 'p3' && f.kind === 'prototyping');
    assert.strictEqual(code.length, 1);
    assert.deepStrictEqual(
      (await r.boards()).filter(b => b.id === 'm1').map(b => b.folder),
      ['mf'],
    );
    const waiting = execFileSync('git', ['-C', r.copyAt('more'), 'status', '--porcelain', '--', 'fenmyr/boards']);
    assert.doesNotMatch(waiting.toString(), /^ ?D/m);
  });

  await c.check('boards that are here in no project stop it too, and closing says where the copy is', async () => {
    await r.fromGitHub();
    await r.sees(/ann\/loose/);
    await r.choose('ann/loose');
    await r.sees(/already on this computer, outside any project/);
    await r.press('done');
    await quiet(page, { motion: false });
    assert.match(await r.said(), /The copy of ann\/loose is still in ~[\\/]fenmyr-projects[\\/]loose/);
    assert.deepStrictEqual(names(), ['Acme', 'By hand', 'Third']);
    assert.strictEqual((await r.boards()).filter(b => b.id === 'stray').length, 1);
  });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
