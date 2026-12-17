// A project's commit takes the boards that live in its repo (#518): the bar counts them apart from files, the question
// names each board that joins, changes or leaves, and the commit holds fenmyr/ with the prototypes and nothing else.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-boards-commit-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], {
    encoding: 'utf8',
  }).trim();
fs.writeFileSync(`${repo}/notes.txt`, 'the person’s own file\n');
git('add', '-A');
git('commit', '-qm', 'start');
git('config', 'user.name', 'T');
git('config', 'user.email', 't@e.st');
fs.writeFileSync(`${repo}/notes.txt`, 'changed, and never Fenmyr’s to commit\n');

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 120, body: 'Hi' };
const l = await launch({ boards: [{ id: 'here', name: 'Here', cards: [note] }], open: 'here' });
const { page } = l;
await page.evaluate(async repo => {
  await window.Fenmyr.saveFolders({
    projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
    folders: [
      { id: 'kept', name: 'Plans', project: 'p1', open: true },
      { id: 'own', name: 'Not synced', project: 'p1', open: true, kind: 'notSynced' },
    ],
    order: {},
  });
  const made = { cards: [], wires: [], tray: [] };
  await window.Fenmyr.save({ id: 'plan', name: 'Plan', folder: 'kept', ...made });
  await window.Fenmyr.save({ id: 'mine', name: 'Mine', folder: 'own', ...made });
  await window.__fenmyr.refreshBoards();
}, repo);

if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
  await page.click('#mPill');
const state = (text: RegExp) => page.locator('#prGit.on .pg-state', { hasText: text }).waitFor();
// the bar reads git again when the window comes back, as after any change it didn't make itself
const home = async () => {
  await page.evaluate(() => window.__fenmyr.openHome('project:p1'));
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await still(page);
};
// the newest question: an earlier one stays in the chat, so the wait is for one more than there was
const questions = page.locator('#mcList .mc-msg.myra').filter({ hasText: /^Commit .+ to main\?/ });
const ask = async () => {
  const had = await questions.count();
  await page.click('#prGit [data-git="commit"]');
  await questions.nth(had).waitFor();
  return (await questions.nth(had).textContent()) ?? '';
};
const tap = (label: RegExp) => page.locator('#mcList .m-acts button', { hasText: label }).last().click();
const lastCommit = () => git('show', '--name-status', '--format=%s').split('\n').slice(2);
const c = checks();

await c.check('the bar and the project’s mark count a kept board apart from files', async () => {
  await home();
  // the files: the project file, and fenmyr/.gitattributes, which keeps git off the boards' line endings
  await state(/^Project: 2 files and 1 board not committed/);
  await page
    .locator(
      '#boards .node.project .repo-mark[aria-label="Waiting in this project’s repo: 2 files to commit · 1 board to commit. Click to open the git bar."]',
    )
    .waitFor({ state: 'attached' });
});
await c.check('the question names the board that joins, and the commit takes fenmyr/ and nothing else', async () => {
  const words = await ask();
  assert.match(words, /Commit 3 changed files in acme\/fenmyr to main\?/);
  assert.match(words, /Joining the repo: “Plan”\./);
  assert.doesNotMatch(words, /Mine/, 'a board in Not synced never shows');
  await tap(/^Commit$/);
  await state(/^Project: everything committed/);
  assert.deepEqual(lastCommit(), ['A\tfenmyr/.gitattributes', 'A\tfenmyr/boards/plan.json', 'A\tfenmyr/project.json']);
  assert.equal(git('status', '--porcelain'), 'M notes.txt');
});
await c.check('a kept board that changes is named as changed', async () => {
  await page.evaluate(async () => {
    await window.Fenmyr.save({ id: 'plan', name: 'Plan two', folder: 'kept', cards: [], wires: [], tray: [] });
    await window.__fenmyr.refreshBoards();
  });
  await home();
  await state(/^Project: 1 board not committed/);
  assert.match(await ask(), /Changed: “Plan two”\./);
  await tap(/^Commit$/);
  await state(/^Project: everything committed/);
  assert.deepEqual(lastCommit(), ['M\tfenmyr/boards/plan.json']);
});
await c.check('a deleted board leaves the repo, counted since its name is gone', async () => {
  await page.evaluate(async () => {
    await window.Fenmyr.remove('plan');
    await window.__fenmyr.refreshBoards();
  });
  await home();
  await state(/^Project: 1 file and 1 board not committed/);
  assert.match(await ask(), /Leaving the repo: 1 deleted board\./);
  await tap(/^Commit$/);
  await state(/^Project: everything committed/);
  assert.deepEqual(lastCommit(), ['D\tfenmyr/boards/plan.json', 'M\tfenmyr/project.json']);
});

await l.close();
c.done();
fs.rmSync(work, { recursive: true, force: true });
