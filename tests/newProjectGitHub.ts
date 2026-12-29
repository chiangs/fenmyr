// New project → From GitHub: the repo's folders and boards become a project, with no board made for it, and the window
// is on it in Home. The project exists only once its repo is on this computer, so going back, closing the dialog, a copy
// that fails and a library that can't be saved all leave none, and a copy that worked is kept and named. gh is a
// stand-in, and GitHub bare repos on this machine.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { ghAsked, ghStandIn, githubRepo } from './support/ghStandIn.ts';
import { heldBack, projectRepo, repoDialog } from './support/githubProjects.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-new-gh-')));
const bin = path.join(work, 'bin'),
  github = path.join(work, 'github');
projectRepo(github, 'ann', 'acme', { boards: { plan: 'Plan', notes: 'Notes' }, folder: 'ideas', prototyping: true });
for (const n of ['typed', 'late', 'held', 'full', 'open', 'twice'])
  projectRepo(github, 'ann', n, { boards: { [`${n}-b`]: 'Board' }, folder: `${n}-f` });
githubRepo(github, 'ann', 'plain', { 'README.md': '# Plain\n' });
githubRepo(github, 'ann', 'empty');
const names = ['acme', 'typed', 'late', 'held', 'full', 'twice', 'plain', 'empty', 'missing'];
const env = ghStandIn(bin, github, 'ann', [
  ...names.map(name => ({ owner: 'ann', name, private: true })),
  { owner: 'ann', name: 'open', private: false },
]);

const l = await launch({ env: { ...env, GIT_CONFIG_NOSYSTEM: '1' } });
const { page } = l;
const r = repoDialog(l);
const c = checks({
  progress: true,
  after: () => page.evaluate(() => document.querySelector('.tdlg-wrap')?.remove()),
});
const projects = () => r.library().projects.map(p => p.name);

try {
  await c.check('the repo’s folders and boards become a project named after it, and Home is on it', async () => {
    const had = (await r.boards()).length;
    await r.fromGitHub();
    await r.sees(/ann\/acme/);
    assert.match(await r.screen(), /makes a project from it/);
    assert.deepStrictEqual(projects(), [], 'choosing the row makes no project');
    await r.choose('ann/acme');
    await r.closed();
    const p = r.project('acme');
    assert.deepStrictEqual(p?.repo, {
      path: r.copyAt('acme'),
      made: true,
      github: { owner: 'ann', name: 'acme', account: 'ann' },
    });
    assert.deepStrictEqual(
      r
        .library()
        .folders.map(f => [f.name, f.kind ?? ''])
        .sort(),
      [
        ['Code', 'prototyping'],
        ['Ideas', ''],
        ['Not synced', 'notSynced'],
      ],
      'the repo’s folders and Not synced, with no Boards folder',
    );
    const boards = await r.boards();
    assert.strictEqual(boards.length, had + 2, 'no blank board');
    assert.deepStrictEqual(
      boards
        .filter(b => b.folder === 'ideas')
        .map(b => b.name)
        .sort(),
      ['Notes', 'Plan'],
    );
    const at = await r.at();
    assert.deepStrictEqual([at.home, at.title], [true, 'acme']);
    assert.match(await r.said(), /“acme” is here from GitHub, with 2 boards/);
    const waiting = execFileSync('git', ['-C', r.copyAt('acme'), 'status', '--porcelain', '--', 'fenmyr/boards']);
    assert.strictEqual(waiting.toString(), '', 'and git has no board to commit or remove');
  });

  await c.check('a name typed is the project’s, and Back keeps it', async () => {
    await r.fromGitHub('Client work');
    await r.sees(/ann\/typed/);
    await r.press('back');
    await page.waitForSelector('#npDlg');
    assert.strictEqual(await page.inputValue('#npName'), 'Client work');
    await page.click('#npDlg .np-row:has-text("From GitHub")');
    await r.sees(/ann\/typed/);
    await r.choose('ann/typed');
    await r.closed();
    assert.strictEqual(r.project('Client work')?.repo?.path, r.copyAt('typed'));
  });

  await c.check('a repo with no Fenmyr boards gets a Boards folder, and + Board there is one that syncs', async () => {
    for (const name of ['plain', 'empty']) {
      await r.fromGitHub();
      await r.sees(/ann\/plain/);
      await r.choose(`ann/${name}`);
      await r.closed();
      const p = r.project(name),
        folders = r.library().folders.filter(f => f.project === p?.id);
      assert.deepStrictEqual(
        folders
          .map(f => f.name)
          .sort()
          .slice(0, 2),
        ['Boards', 'Not synced'],
        name,
      );
      assert.ok(!(await r.boards()).some(b => folders.some(f => f.id === b.folder)), 'and no board');
      assert.match(await r.said(), new RegExp(`“${name}” is here from GitHub. Its repo has no boards yet`));
      await page.evaluate(() => document.getElementById('newBoard')?.click());
      await quiet(page, { motion: false });
      const into = await page.evaluate(() => window.__fenmyr.curBoard()?.folder);
      assert.strictEqual(folders.find(f => f.id === into)?.name, 'Boards', '+ Board from its Home, not in Not synced');
    }
  });

  await c.check('a copy that fails says why on the list, and leaves no project and no folder', async () => {
    const was = projects(),
      copies = r.copies();
    await r.fromGitHub();
    await r.sees(/ann\/missing/);
    await r.choose('ann/missing');
    await page.waitForFunction(() => !!document.querySelector('.rl-problem')?.textContent);
    assert.match(await r.screen(), /ann\/acme/, 'the list is still there to choose from');
    await r.press('back');
    await page.keyboard.press('Escape');
    assert.deepStrictEqual([projects(), r.copies()], [was, copies]);
  });

  await c.check('an address typed while the list is asked for goes on where it was', async () => {
    const held = await heldBack(page, 'ghRepoList');
    await r.fromGitHub();
    await held.reached();
    await page.click('#rlAddr');
    await page.keyboard.type('https://github');
    await held.letGo();
    await r.sees(/ann\/acme/);
    await page.keyboard.type('.com/ann/twice?tab=readme');
    assert.strictEqual(await page.inputValue('#rlAddr'), 'https://github.com/ann/twice?tab=readme');
  });

  await c.check('one account’s list that comes in late never draws over another’s', async () => {
    await page.evaluate(() => {
      const { ghStatus, ghRepoList } = window.Fenmyr;
      window.Fenmyr.ghStatus = async () => {
        const st = await ghStatus();
        if (st.kind !== 'ready') return st;
        const [ann] = st.accounts;
        return ann ? { ...st, accounts: [ann, { ...ann, login: 'bea', active: false }] } : st;
      };
      window.Fenmyr.ghRepoList = async account => {
        if (account === 'bea') return [{ owner: 'bea', name: 'hers', private: true }];
        await new Promise<void>(go => Reflect.set(window, '__annAnswers', go));
        return ghRepoList(account);
      };
      Reflect.set(window, '__realGh', () => Object.assign(window.Fenmyr, { ghStatus, ghRepoList }));
    });
    await r.fromGitHub();
    await page.selectOption('#rlAcct', 'bea');
    await r.sees(/bea\/hers/);
    await page.evaluate(() => {
      Reflect.get(window, '__annAnswers')();
      Reflect.get(window, '__realGh')();
    });
    await quiet(page, { motion: false });
    assert.match(await r.screen(), /bea\/hers/);
    assert.doesNotMatch(await r.screen(), /ann\/acme/);
  });

  await c.check('Enter twice on an address makes one copy, and leaving before it starts makes none', async () => {
    for (const leave of [true, false]) {
      const held = await heldBack(page, 'ghRepoVisibility');
      await r.fromGitHub();
      await r.sees(/ann\/acme/);
      await page.fill('#rlAddr', 'https://github.com/ann/twice?tab=readme#top');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await held.reached();
      if (leave) await page.keyboard.press('Escape');
      await held.letGo();
      await r.closed();
      assert.deepStrictEqual(
        [ghAsked(bin).filter(x => x.startsWith('repo clone ann/twice')).length, r.copies().includes('twice')],
        leave ? [0, false] : [1, true],
      );
    }
    assert.ok(r.project('twice')?.repo);
  });

  await c.check('closing the dialog during the copy makes no project, and says where the copy is', async () => {
    const was = projects();
    const held = await heldBack(page, 'ghRepoClone');
    await r.fromGitHub();
    await r.sees(/ann\/late/);
    await r.choose('ann/late');
    await held.reached();
    await page.click('.rl-body [data-a="done"]');
    await r.closed();
    await held.letGo();
    await page.waitForFunction(() =>
      window.__fenmyr.said().some(m => /The copy of ann\/late is still in/.test(m.text)),
    );
    await quiet(page, { motion: false });
    assert.deepStrictEqual(projects(), was);
    assert.ok(fs.existsSync(path.join(r.copyAt('late'), 'fenmyr')), 'the finished copy is kept');
    assert.ok(!(await r.boards()).some(b => b.id === 'late-b'), 'and its board isn’t in the library');
  });

  await c.check('while the project is being saved the dialog holds, and it is made', async () => {
    const held = await heldBack(page, 'saveFolders');
    await r.fromGitHub();
    await r.sees(/ann\/held/);
    await r.choose('ann/held');
    await held.reached();
    await page.mouse.click(4, 4);
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('.rl-body').count(), 'a click outside and Escape leave it open');
    await held.letGo();
    await r.closed();
    assert.ok(r.project('held')?.repo);
  });

  await c.check('a library that can’t be saved leaves no project, and says why and where the copy is', async () => {
    const was = projects();
    await page.evaluate(() => {
      const real = window.Fenmyr.saveFolders;
      window.Fenmyr.saveFolders = async () => {
        window.Fenmyr.saveFolders = real;
        throw new Error('ENOSPC: no space left on device');
      };
    });
    await r.fromGitHub();
    await r.sees(/ann\/full/);
    await r.choose('ann/full');
    await r.sees(/ENOSPC/);
    await r.press('done');
    await quiet(page, { motion: false });
    assert.match(await r.said(), /The copy of ann\/full is still in ~[\\/]fenmyr-projects[\\/]full/);
    await page.evaluate(() => window.__fenmyr.openHome('all'));
    await quiet(page, { motion: false });
    const shown = await page.evaluate(() =>
      [...document.querySelectorAll('#homeGrid .tile.project .tile-meta b')].map(b => b.textContent),
    );
    assert.deepStrictEqual([projects(), shown.includes('full')], [was, false]);
  });

  await c.check('a public repo asks first, and Back goes back to the list', async () => {
    await r.fromGitHub();
    await r.sees(/ann\/open/);
    await r.choose('ann/open');
    await r.sees(/ann\/open is public on GitHub/);
    assert.ok(!r.copies().includes('open'), 'nothing is copied yet');
    await r.press('back');
    await r.sees(/ann\/acme/);
    await r.choose('ann/open');
    await r.press('publicYes');
    await r.closed();
    assert.ok(r.project('open')?.repo);
  });

  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
}

// A computer whose git has no name and email yet: they are asked for after the copy.
const nobody = { ...env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(work, 'none') };
const l2 = await launch({ env: nobody });
const r2 = repoDialog(l2);
const unnamed = checks({ progress: true });
try {
  await unnamed.check(
    'stopping at the name and email makes no project and names the copy; filling them in makes it',
    async () => {
      for (const fill of [false, true]) {
        await r2.fromGitHub();
        await r2.sees(/ann\/acme/);
        await r2.choose('ann/acme');
        await r2.sees(/name and email/);
        if (fill) {
          await l2.page.fill('#rlName', 'Ann Lee');
          await l2.page.fill('#rlEmail', 'ann@example.com');
        }
        await r2.press(fill ? 'identity' : 'done');
        await r2.closed();
        assert.strictEqual(r2.library().projects.length, fill ? 1 : 0);
        if (!fill) assert.match(await r2.said(), /The copy of ann\/acme is still in ~[\\/]fenmyr-projects[\\/]acme/);
      }
      assert.strictEqual(
        r2.project('acme')?.repo?.path,
        r2.copyAt('acme-2'),
        'a second copy, since the first was kept',
      );
    },
  );
  assert.deepStrictEqual(l2.errors, []);
} finally {
  await l2.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
unnamed.done();
