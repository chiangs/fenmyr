// Myra and git from any board (#385): she is told what waits in each linked project's repo, and her commit, push or pull
// asks first, naming the repo, about the project she names or the one in view. A name that matches no project is never
// taken for another, and a project with no repo gets the button that links one.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { quiet, still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-myra-git-');
const garden = path.join(work, 'garden'),
  other = path.join(work, 'teammate'),
  bin = path.join(work, 'bin'),
  asked = path.join(work, 'asked.txt');
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], {
    encoding: 'utf8',
  }).trim();
const commitAll = (dir: string, message: string) => {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', message);
};
// a bare repo standing in for GitHub, with everything in `dir` pushed to it
const putOnline = (dir: string) => {
  const bare = `${dir}.git`;
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  git(dir, 'remote', 'add', 'origin', bare);
  git(dir, 'push', '-q', '-u', 'origin', 'main');
  return bare;
};
// a stand-in Claude Code that keeps what it was asked and answers with a push of the project it was asked about
fs.mkdirSync(bin);
const answer = JSON.stringify({ say: 'Garden has 1 commit to push.', git: { action: 'push', project: 'Garden' } });
fs.writeFileSync(path.join(work, 'answer.json'), JSON.stringify({ type: 'result', is_error: false, result: answer }));
fs.writeFileSync(
  path.join(bin, 'claude'),
  `#!/bin/sh\nprompt=$(cat)\ncase "$prompt" in *'anything to push'*) printf '%s' "$prompt" > '${asked}' ;; esac\ncat '${work}/answer.json'\n`,
  { mode: 0o755 },
);

const l = await launch({ env: { PATH: `${bin}:${process.env.PATH ?? ''}` } });
const { page } = l;
type Reply = Parameters<typeof window.__fenmyr.applyMyra>[0];
const reply = async (r: Reply) => {
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), r);
  await quiet(page);
};
const lines = () =>
  page.evaluate(() => [...document.querySelectorAll('#mcList .mc-msg.myra')].map(m => m.firstChild?.textContent ?? ''));
const last = async () => (await lines()).at(-1) ?? '';
const says = (text: string | RegExp) => page.locator('#mcList .mc-msg.myra', { hasText: text }).last().waitFor();
const buttons = () =>
  page.evaluate(() =>
    [...([...document.querySelectorAll('#mcList .mc-msg.myra')].at(-1)?.querySelectorAll('.m-acts button') ?? [])].map(
      b => b.textContent,
    ),
  );
const tap = (label: string) =>
  page.locator('#mcList .mc-msg.myra').last().locator('.m-acts button', { hasText: label }).click();
const facts = () =>
  page.evaluate(() => window.__fenmyr.lib().projects.map(p => [p.name, p.repo ? (p.repo.git ?? 'unread') : null]));

const c = checks();
try {
  git(repo, 'config', 'user.name', 'T');
  git(repo, 'config', 'user.email', 't@e.st');
  await openPrototype(page, repo);
  commitAll(repo, 'start');
  putOnline(repo);
  fs.mkdirSync(garden);
  git(garden, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(garden, 'README.md'), 'Garden\n');
  commitAll(garden, 'start');
  const gardenOnline = putOnline(garden);
  fs.writeFileSync(path.join(garden, 'beds.txt'), 'Beans\n');
  commitAll(garden, 'Plan the beds');
  fs.writeFileSync(path.join(repo, 'prototypes/design.md'), 'Rounder.\n');
  fs.writeFileSync(path.join(repo, 'prototypes/checkout-flow/notes.md'), 'One\n');
  await page.evaluate(
    async ({ repo, garden }) => {
      await window.Fenmyr.saveFolders({
        projects: [
          { id: 'p1', name: 'Acme', open: true, repo: { path: repo } },
          { id: 'p2', name: 'Garden', open: true, repo: { path: garden } },
          { id: 'p3', name: 'Paper', open: true },
        ],
        folders: [
          { id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true },
          { id: 'f1', name: 'Plans', project: 'p1', open: true },
          { id: 'f3', name: 'Lists', project: 'p3', open: true },
        ],
        order: {},
      });
      const made = { cards: [], wires: [], tray: [] };
      await window.Fenmyr.save({ id: 'plan', name: 'Plan', folder: 'f1', ...made });
      await window.Fenmyr.save({ id: 'list', name: 'List', folder: 'f3', ...made });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('plan');
    },
    { repo, garden },
  );
  await page.click('#mPill');
  await still(page);

  await c.check('she is told what waits in every linked project, the ones not in view too', async () => {
    const none = { toCommit: 0, toPush: 0, toPull: 0 };
    await page.waitForFunction(() => window.__fenmyr.lib().projects.every(p => !p.repo || p.repo.git));
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await quiet(page);
    // as it is sent: a field with nothing in it is left out. Acme's Plan board is a file in its repo, not committed yet
    assert.deepEqual(JSON.parse(JSON.stringify(await facts())), [
      ['Acme', { branch: 'main', ...none, toCommit: 3, boardsToCommit: 1, online: true }],
      ['Garden', { branch: 'main', ...none, toPush: 1, online: true }],
      ['Paper', null],
    ]);
  });

  await c.check('asked about another project, she reads its state and offers the push, naming its repo', async () => {
    await page.fill('#mcInput', 'Has the Garden project got anything to push?');
    await page.press('#mcInput', 'Control+Enter');
    await says(/^Push main of garden to .*garden\.git\?/);
    assert((await lines()).includes('Garden has 1 commit to push.'), 'after her own line');
    const prompt = fs.readFileSync(asked, 'utf8');
    assert.match(prompt, /"name":\s*"Garden"[^}]*"repo":[^}]*"git":\s*\{[^}]*"toPush":\s*1/);
    assert.equal(git(gardenOnline, 'log', '-1', '--format=%s'), 'start', 'nothing is pushed yet');
    await tap('Push main to');
    await says('Pushed.');
    assert.equal(git(gardenOnline, 'log', '-1', '--format=%s'), 'Plan the beds');
  });

  await c.check('a commit from an ordinary board asks about its project’s prototypes, with her message', async () => {
    await reply({ say: 'Saving that.', git: { action: 'commit', message: 'Round the corners' } });
    // with the Plan board and the project's file, which join the repo in the same commit
    await says('Commit 2 changed files in acme/prototypes and 2 changed files in acme/fenmyr to main?');
    assert.match(await last(), /Message: “Round the corners”/);
    await tap('Not now');
  });

  await c.check('on a prototype, naming its own project still commits that prototype', async () => {
    await page.evaluate(() => window.__fenmyr.openBoard('pb'));
    await quiet(page);
    await reply({ say: 'Saving that.', git: { action: 'commit', message: 'Add notes', project: 'acme' } });
    await says('Commit 1 changed file in acme/prototypes/checkout-flow and 1 changed file every prototype shares');
    await tap('Not now');
    await page.evaluate(() => window.__fenmyr.openBoard('plan'));
    await page.click('#mPill');
    await still(page);
  });

  await c.check('a pull asks first, and says so when there is nothing new', async () => {
    await reply({ say: 'Let me look.', git: { action: 'pull', project: 'Garden' } });
    await says('GitHub has nothing new for garden.');
    execFileSync('git', ['clone', '-q', gardenOnline, other]);
    fs.writeFileSync(path.join(other, 'later.txt'), 'Peas\n');
    commitAll(other, 'Add peas');
    git(other, 'push', '-q');
    await reply({ say: 'Let me look again.', git: { action: 'pull', project: 'Garden' } });
    await says('Pull 1 commit from GitHub into main of garden?');
    assert(!fs.existsSync(path.join(garden, 'later.txt')), 'nothing is pulled before the person says so');
    await tap('Pull');
    await says('Pulled.');
    assert(fs.existsSync(path.join(garden, 'later.txt')));
  });

  await c.check('a project with no repo gets the button that links one, and no question', async () => {
    await reply({ say: 'It needs a repo first.', git: { action: 'push', project: 'Paper' } });
    assert.equal(await last(), 'It needs a repo first.');
    assert.deepEqual(await buttons(), ['Link “Paper” to a repo ✦']);
  });

  await c.check('a name that matches no project is not taken for the open one', async () => {
    await reply({ say: 'Saving that.', git: { action: 'commit', project: 'Gardn' } });
    await says('I can’t find a project called “Gardn”.');
    assert.deepEqual((await lines()).slice(-2), ['Saving that.', 'I can’t find a project called “Gardn”.']);
  });

  await c.check('on a project’s Home, the project shown is the one meant, with or without a repo', async () => {
    await page.evaluate(() => window.__fenmyr.openHome('project:p2'));
    await quiet(page);
    assert.equal(await page.evaluate(() => window.__fenmyr.lib().onHomeOf), 'Garden');
    await reply({ say: 'Here.', git: { action: 'push' } });
    await says(/^Push main of garden to /);
    await tap('Not now');
    await page.evaluate(() => window.__fenmyr.openHome('project:p3'));
    await quiet(page);
    await reply({ say: 'This one has none.', git: { action: 'push' } });
    assert.deepEqual(await buttons(), ['Link “Paper” to a repo ✦']);
  });

  c.done();
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
