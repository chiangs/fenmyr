// What a project's commit question says of boards and pictures beyond git's list of files (#518). Boards that no commit
// has held are named as joining, with one line saying Not synced keeps boards here; a board that was committed before
// and joins again is not new. A picture over 25 MB is named with its board, and the commit takes the note the repo holds
// in its place, never the picture.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-commit-notes-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], {
    encoding: 'utf8',
  }).trim();
fs.writeFileSync(`${repo}/notes.txt`, 'the person’s own file\n');
git('add', '-A');
git('commit', '-qm', 'start');
git('config', 'user.name', 'T');
git('config', 'user.email', 't@e.st');

const NOT_SYNCED = 'Boards in Not synced stay on this computer.';
const note = { id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 120, body: 'Hi' };
const l = await launch({ boards: [{ id: 'here', name: 'Here', cards: [note] }], open: 'here' });
const { page } = l;
const save = (board: Record<string, unknown>) =>
  page.evaluate(async board => {
    await window.Fenmyr.save({ cards: [], wires: [], tray: [], ...board, id: String(board.id) });
    await window.__fenmyr.refreshBoards();
  }, board);
await page.evaluate(async repo => {
  await window.Fenmyr.saveFolders({
    projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
    folders: [
      { id: 'kept', name: 'Plans', project: 'p1', open: true },
      { id: 'own', name: 'Not synced', project: 'p1', open: true, kind: 'notSynced' },
    ],
    order: {},
  });
}, repo);
await save({ id: 'plan', name: 'Plan', folder: 'kept' });
await save({ id: 'list', name: 'List', folder: 'kept' });
await save({ id: 'mine', name: 'Mine', folder: 'own' });

if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
  await page.click('#mPill');
const state = (text: RegExp) => page.locator('#prGit.on .pg-state', { hasText: text }).waitFor();
const home = async () => {
  await page.evaluate(() => window.__fenmyr.openHome('project:p1'));
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await still(page);
};
const questions = page.locator('#mcList .mc-msg.myra').filter({ hasText: /^Commit .+ to main\?/ });
const ask = async () => {
  const had = await questions.count();
  await page.click('#prGit [data-git="commit"]');
  await questions.nth(had).waitFor();
  return (await questions.nth(had).textContent()) ?? '';
};
const commit = async () => {
  await page
    .locator('#mcList .m-acts button', { hasText: /^Commit$/ })
    .last()
    .click();
  await state(/^Project: everything committed/);
};
const lastCommit = () => git('show', '--name-status', '--format=%s').split('\n').slice(2);
const times = (words: string, line: string) => words.split(line).length - 1;
const c = checks();

await c.check('boards no commit has held are named as joining, with the Not synced line once', async () => {
  await home();
  await state(/2 boards not committed/);
  const words = await ask();
  assert.match(words, /Joining the repo: “List”, “Plan”\./);
  assert.strictEqual(times(words, NOT_SYNCED), 1, words);
  assert.doesNotMatch(words, /Mine/, 'a board in Not synced never shows');
  await commit();
});

await c.check('a picture over 25 MB is named with its board, and only its note is committed', async () => {
  const big = path.join(l.data, 'fenmyr', 'media', 'big.png');
  fs.mkdirSync(path.dirname(big), { recursive: true });
  fs.closeSync(fs.openSync(big, 'w'));
  fs.truncateSync(big, 30 * 1024 * 1024);
  await save({
    id: 'plan',
    name: 'Plan',
    folder: 'kept',
    cards: [{ id: 'i', type: 'image', x: 0, y: 0, w: 200, h: 150, src: 'fenmyrmedia://media/big.png' }],
  });
  await home();
  await state(/1 file and 1 board not committed/);
  const words = await ask();
  assert.match(
    words,
    /Changed: “Plan”\. A picture on “Plan” is over 25 MB, so it stays on this computer and isn’t pushed\./,
  );
  assert.strictEqual(times(words, NOT_SYNCED), 0, 'no board joins');
  await commit();
  assert.deepStrictEqual(lastCommit(), ['M\tfenmyr/boards/plan.json', 'A\tfenmyr/media/big.png.too-big']);
  assert.ok(fs.existsSync(big), 'the picture is still in Fenmyr’s folder');
});

await c.check('a board committed before that joins again isn’t new, and the picture isn’t named again', async () => {
  await save({ id: 'list', name: 'List', folder: 'own' });
  await home();
  await state(/1 board not committed/);
  await ask();
  await commit();
  await save({ id: 'list', name: 'List', folder: 'kept' });
  await save({ id: 'plan', name: 'Plan again', folder: 'kept' });
  await home();
  const words = await ask();
  assert.match(words, /Joining the repo: “List”\./);
  assert.strictEqual(times(words, NOT_SYNCED), 0, words);
  assert.doesNotMatch(words, /over 25 MB/, 'its note was committed already');
});

await l.close();
c.done();
fs.rmSync(work, { recursive: true, force: true });
