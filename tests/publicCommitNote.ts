// The commit question of a linked project whose GitHub repo isn't known to be private says so once, before the boards
// joining the repo for the first time (#518): "… is public on GitHub", or that Fenmyr couldn't find out when GitHub
// doesn't say. It isn't said again that session, nor for a repo GitHub says is private. gh is a stand-in.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { ghStandIn } from './support/ghStandIn.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-public-note-')));
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], { encoding: 'utf8' });
const repoFor = (name: string) => {
  const dir = path.join(work, name);
  fs.mkdirSync(dir);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'T');
  git(dir, 'config', 'user.email', 't@e.st');
  // the short form, which the stand-in's address for GitHub leaves as it is
  git(dir, 'remote', 'add', 'origin', `git@github.com:ann/${name}.git`);
  return dir;
};
const env = ghStandIn(path.join(work, 'bin'), path.join(work, 'github'), 'ann', [
  { owner: 'ann', name: 'open', private: false },
  { owner: 'ann', name: 'shut', private: true },
]);
const repos = { open: repoFor('open'), shut: repoFor('shut'), quiet: repoFor('quiet') };

const l = await launch({ env });
const { page } = l;
await page.evaluate(async repos => {
  const github = (name: string) => ({ owner: 'ann', name, account: 'ann' });
  await window.Fenmyr.saveFolders({
    projects: Object.entries(repos).map(([name, root]) => ({
      id: name,
      name,
      open: true,
      repo: { path: root, github: github(name) },
    })),
    folders: Object.keys(repos).map(name => ({ id: `${name}f`, name: 'Ideas', project: name, open: true })),
    order: {},
  });
  await window.__fenmyr.refreshBoards();
}, repos);
const save = (id: string, folder: string) =>
  page.evaluate(
    async ({ id, folder }) => {
      await window.Fenmyr.save({ id, name: id, folder, cards: [], wires: [], tray: [] });
      await window.__fenmyr.refreshBoards();
    },
    { id, folder },
  );

if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
  await page.click('#mPill');
const questions = page.locator('#mcList .mc-msg.myra').filter({ hasText: /^Commit .+ to main\?/ });
async function ask(project: string) {
  await page.evaluate(id => window.__fenmyr.openHome(`project:${id}`), project);
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.locator('#prGit.on [data-git="commit"]').waitFor();
  await still(page);
  const had = await questions.count();
  await page.click('#prGit [data-git="commit"]');
  await questions.nth(had).waitFor();
  return (await questions.nth(had).textContent()) ?? '';
}
async function commit() {
  await page
    .locator('#mcList .m-acts button', { hasText: /^Commit$/ })
    .last()
    .click();
  await page.locator('#prGit.on .pg-state', { hasText: /everything committed/ }).waitFor();
}
const PUBLIC = 'ann/open is public on GitHub. Anyone can read what you push there.';
const times = (words: string, line: string) => words.split(line).length - 1;

const c = checks();
try {
  await c.check('a commit with no board joining for the first time has no note', async () => {
    await save('plan', 'openf');
    git(repos.open, 'add', '-A');
    git(repos.open, 'commit', '-qm', 'plan, committed outside Fenmyr');
    await page.evaluate(async () => {
      await window.Fenmyr.save({ id: 'plan', name: 'plan again', folder: 'openf', cards: [], wires: [], tray: [] });
    });
    const words = await ask('open');
    assert.match(words, /Changed: “plan again”\./);
    assert.strictEqual(times(words, PUBLIC), 0, words);
  });

  await c.check('a public repo is named once, before the boards joining it', async () => {
    await save('list', 'openf');
    const words = await ask('open');
    assert.strictEqual(times(words, PUBLIC), 1, words);
    assert.ok(words.indexOf(PUBLIC) < words.indexOf('Joining the repo: “list”.'), words);
    await commit();
  });

  await c.check('it isn’t said again for boards joining later', async () => {
    await save('more', 'openf');
    const words = await ask('open');
    assert.match(words, /Joining the repo: “more”\./);
    assert.strictEqual(times(words, PUBLIC), 0, words);
  });

  await c.check('a repo GitHub says is private gets no note', async () => {
    await save('safe', 'shutf');
    const words = await ask('shut');
    assert.match(words, /Joining the repo: “safe”\./);
    assert.doesNotMatch(words, /public|Anyone can read/, words);
  });

  await c.check('a repo GitHub says nothing of is named as maybe public', async () => {
    await save('hush', 'quietf');
    const words = await ask('quiet');
    assert.match(
      words,
      /Fenmyr couldn’t find out whether ann\/quiet is private\. If it’s public, anyone can read what you push there\. Joining the repo: “hush”\./,
    );
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
