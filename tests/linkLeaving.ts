// Linking a project to a repo that holds boards which are in Not synced here (#1371). While the project had no repo, Not
// synced was an ordinary folder, so the dialog names those boards before they would leave the repo: they stay in it, go,
// or nothing is linked. The same for a new copy from GitHub and for the project's old folder, whose boards an unlink
// cleared. A board that was private before is never named and never goes in the repo.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { ghStandIn, githubRepo } from './support/ghStandIn.ts';
import { repoDialog } from './support/githubProjects.ts';
import { launch } from './support/launch.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-leaving-')));
const bin = path.join(work, 'bin'),
  github = path.join(work, 'github');
// one project and one repo for each case, so none depends on another; a public repo asks once more before the link
const CASES = ['back', 'keep', 'take', 'old-keep', 'old-take', 'nofolder', 'none', 'public'] as const;
type Case = (typeof CASES)[number];
const board = (id: string, name: string, more: Record<string, unknown>) => ({
  id,
  name,
  cards: [],
  wires: [],
  tray: [],
  ...more,
});
for (const c of CASES)
  githubRepo(github, 'ann', c, {
    [`fenmyr/boards/${c}-plan.json`]: JSON.stringify(board(`${c}-plan`, 'Plan', { folder: `${c}-ideas` })),
    [`fenmyr/boards/${c}-inner.json`]: JSON.stringify(board(`${c}-inner`, 'Inner', { parent: `${c}-plan` })),
    'fenmyr/project.json': JSON.stringify({
      v: 1,
      folders: [{ id: `${c}-ideas`, name: 'Ideas', parent: null }],
      order: {},
      gone: {},
    }),
  });
const l = await launch({
  env: {
    ...ghStandIn(
      bin,
      github,
      'ann',
      CASES.map(name => ({ owner: 'ann', name, private: name !== 'public' })),
    ),
    GIT_CONFIG_NOSYSTEM: '1',
  },
});
const { page } = l;
const r = repoDialog(l);
const c = checks({
  progress: true,
  after: () => page.evaluate(() => document.querySelector('.tdlg-wrap')?.remove()),
});
const fenmyrs = path.join(l.data, 'fenmyr', 'boards');
const status = (dir: string) =>
  execFileSync('git', ['-C', dir, 'status', '--porcelain', '--', 'fenmyr/boards']).toString().trimEnd();
const gone = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'fenmyr/project.json'), 'utf8')).gone;
const folderOf = async (id: string) => (await r.boards()).find(b => b.id === id)?.folder;

const openRepo = async (name: Case) => {
  await page.click(`#boards .node.project:has(.fname:text-is("${name}")) .node-head`, { button: 'right' });
  await page.click('#rowMenu [data-m="repo"]');
  await r.sees(/Made it on another computer\?/);
};
const getCopy = async (name: Case) => {
  await openRepo(name);
  await page.click('.rl-body [data-a="fromGitHub"]');
  await page.waitForSelector('.rl-repo');
  await r.choose(`ann/${name}`);
};
// the project's folder from before the unlink: the repo with its boards cleared from the working tree
const pickOld = async (name: Case) => {
  const old = path.join(work, `old-${name}`);
  execFileSync('git', ['clone', '-q', path.join(github, 'ann', `${name}.git`), old]);
  // over SSH, which the stand-in doesn't point elsewhere, so the app sees whose repo on GitHub it is
  execFileSync('git', ['-C', old, 'remote', 'set-url', 'origin', `git@github.com:ann/${name}.git`]);
  fs.rmSync(path.join(old, 'fenmyr'), { recursive: true });
  await openRepo(name);
  await page.evaluate(dir => Reflect.set(window.Fenmyr, 'repoPick', async () => dir), old);
  await page.click('.rl-body [data-a="pick"]');
  return old;
};
const ASKED = /Not synced here: Plan and 1 board inside it\. Linking takes them out of the repo/;

try {
  await page.evaluate(
    async ({ cases, boards }) => {
      await window.Fenmyr.saveFolders({
        projects: cases.map(id => ({ id, name: id, open: true })),
        folders: cases.flatMap(p => [
          { id: `${p}-ns`, name: 'Not synced', project: p, kind: 'notSynced', open: true },
          { id: `${p}-${p === 'nofolder' ? 'other' : 'ideas'}`, name: 'Ideas', project: p, open: true },
        ]),
        order: {},
      });
      for (const b of boards) await window.Fenmyr.save(b);
      await window.__fenmyr.refreshBoards();
    },
    {
      cases: [...CASES],
      boards: CASES.flatMap(p => [
        board(`${p}-plan`, 'Plan', { folder: p === 'none' ? `${p}-ideas` : `${p}-ns` }),
        board(`${p}-inner`, 'Inner', { parent: `${p}-plan` }),
        board(`${p}-diary`, 'Diary', { folder: `${p}-ns` }),
      ]),
    },
  );

  await c.check('the boards that would leave are named, the private one isn’t, and Back links nothing', async () => {
    await getCopy('back');
    await r.sees(ASKED);
    assert.doesNotMatch(await r.screen(), /Diary/);
    await r.press('back');
    await r.sees(/Made it on another computer\?/);
    await r.press('done');
    await r.closed();
    assert.strictEqual(r.project('back')?.repo, undefined);
    assert.strictEqual(status(r.copyAt('back')), '', 'the copy is as GitHub has it');
    assert.strictEqual(await folderOf('back-plan'), 'back-ns');
  });

  const kept = async (p: Case, dir: string, folder: string) => {
    await r.press('leaveKeep');
    await r.sees(/Online copy/);
    await r.press('done');
    await r.closed();
    assert.strictEqual(r.project(p)?.repo?.path, dir);
    assert.strictEqual(await folderOf(`${p}-plan`), folder);
    assert.doesNotMatch(status(dir), /^.?D/m, 'no board is waiting to be deleted');
    for (const id of ['plan', 'inner']) assert.ok(fs.existsSync(path.join(dir, `fenmyr/boards/${p}-${id}.json`)), id);
    assert.deepStrictEqual(gone(dir), {});
    assert.ok(fs.existsSync(path.join(fenmyrs, `${p}-diary.json`)), 'the private board stays on this computer');
    assert.ok(!fs.existsSync(path.join(dir, `fenmyr/boards/${p}-diary.json`)));
  };
  const taken = async (p: Case, dir: string) => {
    await r.press('leaveTake');
    await r.sees(/Online copy/);
    await r.press('done');
    await r.closed();
    assert.strictEqual(await folderOf(`${p}-plan`), `${p}-ns`);
    assert.strictEqual(status(dir), ` D fenmyr/boards/${p}-inner.json\n D fenmyr/boards/${p}-plan.json`);
    assert.deepStrictEqual(gone(dir), { [`${p}-inner`]: 'notSynced', [`${p}-plan`]: 'notSynced' });
    assert.ok(fs.existsSync(path.join(fenmyrs, `${p}-plan.json`)), 'the board is still here');
  };

  await c.check('kept in the repo: back in the repo’s folder for it, with the board inside it', async () => {
    await getCopy('keep');
    await r.sees(ASKED);
    await kept('keep', r.copyAt('keep'), 'keep-ideas');
  });
  await c.check('taken out: they leave the repo, and the project file says they went to Not synced', async () => {
    await getCopy('take');
    await r.sees(ASKED);
    await taken('take', r.copyAt('take'));
  });
  await c.check('the project’s old folder asks too, and keeps them', async () => {
    const old = await pickOld('old-keep');
    await r.sees(ASKED);
    await kept('old-keep', old, 'old-keep-ideas');
  });
  await c.check('taken out of the old folder, the project file says so as for a new copy', async () => {
    const old = await pickOld('old-take');
    await r.sees(ASKED);
    await taken('old-take', old);
  });
  await c.check('kept when its folder was deleted here: it goes to the first ordinary folder', async () => {
    await getCopy('nofolder');
    await r.sees(ASKED);
    await kept('nofolder', r.copyAt('nofolder'), 'nofolder-other');
  });
  await c.check('with none of the repo’s boards in Not synced, nothing is asked', async () => {
    await getCopy('none');
    await r.sees(/Online copy/);
    assert.ok(!fs.existsSync(path.join(r.copyAt('none'), 'fenmyr/boards/none-diary.json')));
    await r.press('done');
    await r.closed();
  });
  await c.check('no board moves before the question about a public repo is answered', async () => {
    const old = await pickOld('public');
    await r.sees(ASKED);
    await r.press('leaveKeep');
    await r.sees(/Boards in Not synced stay on this computer/);
    await r.press('back');
    await r.sees(ASKED);
    assert.strictEqual(await folderOf('public-plan'), 'public-ns');
    await r.press('leaveKeep');
    await r.press('publicYes');
    await r.sees(/Online copy/);
    assert.strictEqual(await folderOf('public-plan'), 'public-ideas');
    assert.doesNotMatch(status(old), /^.?D/m);
    await r.press('done');
    await r.closed();
  });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
