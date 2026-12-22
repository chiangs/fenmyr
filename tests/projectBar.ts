// The git bar away from a prototype (#385): on an ordinary board of a linked project and on its Home it acts on the
// project's prototypes, and never on other files in the repo. A project's row is marked while something waits, and the
// hourly fetch covers every linked project. A project with no repo shows none of it.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, fromGitMenu, openPrototype } from './support/prototype.ts';
import { quiet, still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-project-bar-');
const garden = path.join(work, 'garden'),
  other = path.join(work, 'teammate');
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], {
    encoding: 'utf8',
  }).trim();
const write = (dir: string, file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};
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
const teammatePushes = (bare: string, file: string) => {
  fs.rmSync(other, { recursive: true, force: true });
  execFileSync('git', ['clone', '-q', bare, other]);
  write(other, file, 'from the teammate\n');
  commitAll(other, `Add ${file}`);
  git(other, 'push', '-q');
};

// the hourly fetch runs when the test says, not an hour from now
const HOURLY = () => {
  const real = window.setInterval.bind(window),
    hourly: (() => void)[] = [];
  Reflect.set(window, '__hourly', hourly);
  Reflect.set(window, 'setInterval', (run: () => void, ms?: number) => {
    if (ms === 60 * 60 * 1000) hourly.push(run);
    return real(run, ms);
  });
};
const l = await launch({
  prepare: async context => {
    await context.addInitScript(HOURLY);
  },
});
const { page } = l;
// The lag knob also delays style changes that have no transition, and a press on the mark focuses the bar's Commit as the
// chat opens, so the chat is shown at once: focus() on a button still held hidden does nothing.
const CHANGES_AT_ONCE = '#myra.chat #mChat, #myra.chat #mChat *';
if (process.env.FENMYR_MOTION_DELAY)
  await page.addStyleTag({ content: `${CHANGES_AT_ONCE} { transition-delay: 0s !important; }` });
const said = () => page.evaluate(() => document.getElementById('mcList')?.textContent ?? '');
const state = (text: string | RegExp) => page.locator('#prGit.on .pg-state', { hasText: text }).waitFor();
const tip = () => page.locator('#prGit .pg-state span').first().getAttribute('data-tip');
const marks = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#boards .node.project')].map(p => [
      p.querySelector('.fname')?.textContent,
      [...p.querySelectorAll<HTMLElement>('.repo-mark')]
        .map(m =>
          m.checkVisibility()
            ? (m.dataset.tip ?? '')
                .replace('Waiting in this project’s repo\n', '')
                .replace('. Click to open the git bar.', '')
            : '',
        )
        .join(),
    ]),
  );
const marked = (project: string, words: string) =>
  page
    .locator('#boards .node.project', { hasText: project })
    .locator(`.repo-mark[aria-label="Waiting in this project’s repo: ${words}. Click to open the git bar."]`)
    .waitFor();
const shown = () => page.evaluate(() => document.getElementById('prGit')?.checkVisibility() ?? false);
const open = async (id: string) => {
  await page.evaluate(async id => {
    if (document.querySelector('#home.on')) document.querySelector<HTMLElement>('#homeClose')?.click();
    await window.__fenmyr.openBoard(id);
  }, id);
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
  await still(page);
};
const home = (at: string) => page.evaluate(at => window.__fenmyr.openHome(at), at);
const comeBack = () => page.evaluate(() => dispatchEvent(new Event('focus')));
const tap = (label: RegExp) => page.locator('#mcList .m-acts button', { hasText: label }).last().click();
const anHourPasses = () =>
  page.evaluate(() => {
    for (const run of Reflect.get(window, '__hourly')) run();
  });
const app = 'prototypes/checkout-flow/src/App.tsx';
const component = (word: string) => `export default function App() { return <p>${word}</p>; }\n`;

const c = checks();
try {
  // Fenmyr commits under the repo's own name
  git(repo, 'config', 'user.name', 'T');
  git(repo, 'config', 'user.email', 't@e.st');
  await openPrototype(page, repo);
  commitAll(repo, 'start');
  const github = putOnline(repo);
  fs.mkdirSync(garden);
  git(garden, 'init', '-q', '-b', 'main');
  write(garden, 'README.md', 'Garden\n');
  commitAll(garden, 'start');
  const gardenOnline = putOnline(garden);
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
          // the ordinary boards are each project's Not synced ones, so only prototypes wait in a repo
          { id: 'f1', name: 'Not synced', project: 'p1', kind: 'notSynced', open: true },
          { id: 'f2', name: 'Not synced', project: 'p2', kind: 'notSynced', open: true },
          { id: 'f3', name: 'Lists', project: 'p3', open: true },
        ],
        order: {},
      });
      const made = { cards: [], wires: [], tray: [] };
      await window.Fenmyr.save({ id: 'plan', name: 'Plan', folder: 'f1', ...made });
      await window.Fenmyr.save({ id: 'beds', name: 'Beds board', folder: 'f2', ...made });
      await window.Fenmyr.save({ id: 'list', name: 'List', folder: 'f3', ...made });
      await window.__fenmyr.refreshBoards();
    },
    { repo, garden },
  );

  await c.check('a board in Not synced shows its project’s repo, and says the board is not in it', async () => {
    await open('plan');
    await state(/^Project: everything committed · GitHub has every commit$/);
    write(repo, app, component('One'));
    write(repo, 'notes.txt', 'not a prototype\n');
    await comeBack();
    await state(/^Project: 1 file not committed · GitHub has every commit$/);
    assert.equal(
      await tip(),
      'Files in acme/prototypes and boards in acme/fenmyr that changed since the last commit. 1 other file changed elsewhere in the repo. This board is kept on this computer, not in the repo.',
    );
  });

  await c.check('its Commit takes the prototypes and nothing else in the repo', async () => {
    await page.click('#prGit [data-git="commit"]');
    await page.locator('#mcList', { hasText: 'Commit 1 changed file in acme/prototypes to main?' }).waitFor();
    assert.match(await said(), /Message: “Update Acme”/);
    await tap(/^Commit$/);
    await state(/^Project: everything committed · 1 commit to push$/);
    assert.equal(git(repo, 'show', '--name-only', '--format=%s'), `Update Acme\n\n${app}`);
    assert.equal(git(repo, 'status', '--porcelain'), '?? notes.txt');
  });

  await c.check('the project’s row says what waits, then Push sends it and the mark goes', async () => {
    assert.deepEqual(await marks(), [['Acme', '1 commit to push']], 'in a project the list shows that project');
    await fromGitMenu(page, 'Push main to GitHub');
    await tap(/^Push main to /);
    await state(/GitHub has every commit$/);
    assert.equal(git(github, 'log', '-1', '--format=%s'), 'Update Acme');
    assert.deepEqual(await marks(), [['Acme', '']]);
  });

  await c.check('a project’s Home shows the bar, and all projects together show none', async () => {
    write(repo, app, component('Two'));
    await home('project:p1');
    await state(/^Project: 1 file not committed/);
    assert.match((await tip()) ?? '', /Boards go in the repo, except those in Not synced\.$/);
    await home('all');
    await page.waitForFunction(() => !document.getElementById('prGit')?.checkVisibility());
    await home('folder:f1');
    await state(/^Project: 1 file not committed/);
    await page.click('#prGit [data-git="commit"]');
    await tap(/^Commit$/);
    await state(/^Project: everything committed · 1 commit to push$/);
  });

  await c.check('a project with no repo has no bar and no mark', async () => {
    await open('list');
    await quiet(page);
    assert.equal(await shown(), false);
    assert.equal(await page.locator('.node.project', { hasText: 'Paper' }).locator('.repo-mark').count(), 0);
  });

  await c.check('another project’s branch never shows while this one’s is read', async () => {
    git(garden, 'switch', '-qc', 'spring');
    try {
      await open('plan');
      await state(/Project/);
      // this board's own reads answered first, so what the spy below sees is about the next board
      await quiet(page);
      await page.evaluate(() => {
        const seen: string[] = [];
        Reflect.set(window, '__branches', seen);
        const bar = document.getElementById('prGit');
        const look = () => {
          if (bar?.checkVisibility()) seen.push(bar.querySelector('.pg-branch')?.textContent ?? '');
        };
        // after the board is swapped, whatever the bar shows is a claim about the new board's project
        const real = window.Fenmyr.gitStatus;
        window.Fenmyr.gitStatus = async root => {
          look();
          const s = await real(root);
          look();
          return s;
        };
      });
      await open('beds');
      await page.locator('#prGit.on .pg-branch', { hasText: 'spring' }).waitFor();
      const seen = await page.evaluate(() => Reflect.get(window, '__branches'));
      assert(Array.isArray(seen) && !seen.includes('main'), `the bar showed ${JSON.stringify(seen)}`);
    } finally {
      // the checks after this one read Garden on main
      git(garden, 'switch', '-q', 'main');
    }
  });

  await c.check('every hour each linked project is checked against GitHub, whichever board is open', async () => {
    await open('list');
    teammatePushes(gardenOnline, 'beds.txt');
    teammatePushes(github, 'acme.txt');
    await anHourPasses();
    await home('all');
    await marked('Garden', '1 commit to pull');
    await marked('Acme', '1 commit to push · 1 commit to pull');
    assert.deepEqual((await marks())[2], ['Paper', '']);
  });

  await c.check(
    'a prototype deleted and not committed can be committed later from another board, then pulled',
    async () => {
      git(repo, 'pull', '-q', '--no-rebase', '--no-edit');
      git(repo, 'push', '-q');
      teammatePushes(github, 'later.txt');
      fs.rmSync(path.join(repo, 'prototypes/checkout-flow'), { recursive: true });
      await open('plan');
      await state(/not committed/);
      await page.click('#prGit [data-git="commit"]');
      await tap(/^Commit$/);
      await state(/^Project: everything committed/);
      assert.equal(git(repo, 'ls-files', 'prototypes/checkout-flow'), '');
      await anHourPasses();
      await state(/1 to pull/);
      await fromGitMenu(page, 'Pull 1 from GitHub');
      await page.locator('#mcList', { hasText: 'Pulled. This is the latest from GitHub' }).waitFor();
      assert(fs.existsSync(path.join(repo, 'later.txt')));
    },
  );

  // the bar a press on a mark leads to: in view, tinted for a moment, with the cursor on its Commit
  const press = async (project: string) => {
    await page.locator('#boards .node.project', { hasText: project }).locator('.repo-mark').click();
    await page.locator('#prGit.on.found').waitFor();
    return page.evaluate(() => ({
      chat: document.getElementById('myra')?.classList.contains('chat'),
      commit: document.activeElement?.matches('#prGit [data-git="commit"]'),
      home: window.__fenmyr.lib().onHomeOf,
      branch: document.querySelector('#prGit .pg-branch')?.textContent,
      open: document.querySelector('#boards .node.project')?.classList.contains('open'),
    }));
  };

  await c.check('a press on the mark opens the closed chat at the bar, and leaves the row as it was', async () => {
    write(repo, 'prototypes/design.md', 'Rounder.\n');
    await open('plan');
    await comeBack();
    await page.locator('#boards .repo-mark[aria-label^="Waiting in this project’s repo: 1 file to commit"]').waitFor();
    await page.click('#mcClose');
    await still(page);
    assert.equal(await shown(), true, 'the closed chat keeps its bar');
    assert.deepEqual(await press('Acme'), { chat: true, commit: true, home: undefined, branch: 'main', open: true });
    await page.waitForFunction(() => !document.querySelector('#prGit.found'));
  });

  await c.check('a press on another project’s mark opens that project first', async () => {
    git(garden, 'switch', '-q', 'spring');
    write(garden, 'prototypes/design.md', 'Greener.\n');
    await comeBack();
    await home('all');
    await marked('Garden', '1 file to commit');
    const { branch, home: at, commit } = await press('Garden');
    assert.deepEqual({ branch, at, commit }, { branch: 'spring', at: 'Garden', commit: true });
  });

  await c.check('unlinking the project takes the bar and the mark away at once', async () => {
    await open('plan');
    await page.evaluate(async () => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true }],
        folders: [{ id: 'f1', name: 'Plans', project: 'p1', open: true }],
        order: {},
      });
      await window.__fenmyr.refreshBoards();
    });
    await page.waitForFunction(() => !document.getElementById('prGit')?.checkVisibility());
    assert.equal(await page.locator('.repo-mark').count(), 0);
  });

  c.done();
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
