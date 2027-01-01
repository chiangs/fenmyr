// A linked project whose boards are in its repo, with a bare repo standing in for GitHub and another clone for the other
// computer, for the tests of the git bar.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import type { Card } from '../../src/shared/model.ts';
import { freshRepo } from './prototype.ts';
import { still } from './settled.ts';

export const NOTE: Card = { id: 'n', type: 'note', x: 100, y: 100, w: 200, h: 120, title: 'Plan', body: 'Hi' };

export function linkedRepo(prefix: string) {
  const { work, repo } = freshRepo(prefix),
    github = path.join(work, 'github.git'),
    other = path.join(work, 'other');
  const git = (dir: string, ...args: string[]) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  // Fenmyr commits under the repo's own name
  git(repo, 'config', 'user.name', 'T');
  git(repo, 'config', 'user.email', 't@e.st');
  git(work, 'init', '-q', '--bare', '-b', 'main', github);
  const commitAll = () => {
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'Work');
  };
  const putOnline = () => {
    commitAll();
    git(repo, 'remote', 'add', 'origin', github);
    git(repo, 'push', '-q', '-u', 'origin', 'main');
  };
  // the other computer pushes a file of its own, so nothing clashes
  const otherPushes = (file: string) => {
    if (!fs.existsSync(other)) git(work, 'clone', '-q', github, other);
    git(other, 'pull', '-q', '--rebase');
    fs.writeFileSync(path.join(other, file), 'from the other computer\n');
    git(other, 'add', '-A');
    git(other, 'commit', '-qm', `Add ${file}`);
    git(other, 'push', '-q');
  };
  return { work, repo, github, git, commitAll, putOnline, otherPushes };
}

/** Links a project to `repo` with one board kept in it, `plan`, opens that board and shows Myra's chat with its git bar. */
export async function openLinked(page: Page, repo: string) {
  await page.evaluate(
    async ({ repo, note }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [
          { id: 'kept', name: 'Plans', project: 'p1', open: true },
          { id: 'own', name: 'Not synced', project: 'p1', open: true, kind: 'notSynced' },
        ],
        order: {},
      });
      // a board without a palette is given one as it opens, and saved again: a change the test didn't make
      const rest = { wires: [], tray: [], palette: [] };
      await window.Fenmyr.save({ id: 'plan', name: 'Plan', folder: 'kept', cards: [note], ...rest });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('plan');
    },
    { repo, note: NOTE },
  );
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
  await still(page);
}

export const barSays = (page: Page, text: RegExp) =>
  page
    .locator('#prGit.on .pg-state', { hasText: text })
    .waitFor({ timeout: 15000 })
    .catch(async (e: unknown) => {
      // whether the press before it was lost, the commit failed or the bar was never drawn again shows only here
      const seen = await page.evaluate(() => ({
        bar: document.getElementById('prGit')?.innerText,
        chat: [...document.querySelectorAll('#mcList .mc-msg')].slice(-3).map(m => m.textContent),
        waits: window.__fenmyr.pendingOps(),
      }));
      throw new Error(`the bar never said ${text}: ${JSON.stringify(seen)}`, { cause: e });
    });
/** The buttons on the bar itself, in the order they show. */
export const barButtons = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('#prGit button')].map(b => b.textContent || 'More'));
export const comeBack = (page: Page) => page.evaluate(() => dispatchEvent(new Event('focus')));

/** Counts the page's calls of one operation from now on; the function it gives reads the count. */
export async function countCalls(page: Page, op: 'gitStatus' | 'gitFetch' | 'gitPull') {
  await page.evaluate(op => {
    const real = window.Fenmyr[op];
    Reflect.set(window, `__${op}`, 0);
    Reflect.set(window.Fenmyr, op, (...args: unknown[]) => {
      Reflect.set(window, `__${op}`, Reflect.get(window, `__${op}`) + 1);
      return Reflect.apply(real, window.Fenmyr, args);
    });
  }, op);
  return (): Promise<number> => page.evaluate(op => Reflect.get(window, `__${op}`), op);
}
