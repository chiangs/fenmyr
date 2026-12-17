import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { ghStandIn } from '../tests/support/ghStandIn.ts';
import { quiet, still } from '../tests/support/settled.ts';
import type { Group, Step } from './visual-myra.ts';

// Leaving a linked project's repo (#518): the question before deleting one with nothing to push and one with work not
// pushed yet (Push first), the Repo… dialog's question before unlinking, and the commit question's note that the repo
// is public. A base without them shows the questions it has. One folder per checkout, as visual-tooBig.ts does.
const parent = path.join(
  os.tmpdir(),
  `fenmyr-visual-leave-${createHash('sha256')
    .update(import.meta.dirname)
    .digest('hex')
    .slice(0, 8)}`,
);
const bin = path.join(parent, 'bin');
const env = { PATH: `${bin}:${process.env.PATH ?? ''}` };

const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=Ann Lee', '-c', 'user.email=ann@example.com', ...args]);
function repo(name: string, origin?: string) {
  const dir = path.join(parent, name);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'Ann Lee');
  git(dir, 'config', 'user.email', 'ann@example.com');
  fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}\n`);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'start');
  if (origin) git(dir, 'remote', 'add', 'origin', origin);
  return dir;
}

const head = (page: Page, name: string) =>
  page.locator('#boards .node.project > .node-head', {
    has: page.locator('.fname', { hasText: new RegExp(`^${name}$`) }),
  });
const close = async (page: Page) => {
  await page.evaluate(() => {
    document.getElementById('rowMenu')?.remove();
    document.querySelector('.rl-body')?.closest('.tdlg-wrap')?.remove();
  });
};
// the delete question on a project's row, with what git said of it once it has
const askDelete =
  (name: string): Step =>
  async page => {
    await close(page);
    await head(page, name).click({ button: 'right' });
    await page.click('#rowMenu [data-m="del"]');
    await quiet(page);
  };

const setUp: Step = async page => {
  fs.rmSync(parent, { recursive: true, force: true });
  ghStandIn(bin, path.join(parent, 'github'), 'ann-lee', [{ owner: 'ann-lee', name: 'site', private: false }]);
  const bare = path.join(parent, 'shop.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const roots = { acme: repo('acme'), shop: repo('shop', bare), site: repo('site', 'git@github.com:ann-lee/site.git') };
  git(roots.shop, 'push', '-q', '-u', 'origin', 'main');
  await page.evaluate(async roots => {
    const projects = Object.entries(roots).map(([id, root]) => ({
      id,
      name: id[0]?.toUpperCase() + id.slice(1),
      open: true,
      repo: {
        path: root,
        ...(id === 'site' ? { github: { owner: 'ann-lee', name: 'site', account: 'ann-lee' } } : {}),
      },
    }));
    await window.Fenmyr.saveFolders({
      projects,
      folders: projects.flatMap(p => [
        { id: `${p.id}ns`, name: 'Not synced', project: p.id, kind: 'notSynced', open: false },
        { id: `${p.id}f`, name: 'Ideas', project: p.id, open: false },
      ]),
      order: {},
    });
    const empty = { cards: [], wires: [], tray: [] };
    for (const p of projects) {
      await window.Fenmyr.save({ id: `${p.id}plan`, name: 'Plan', folder: `${p.id}f`, ...empty });
      await window.Fenmyr.save({ id: `${p.id}notes`, name: 'Notes', folder: `${p.id}ns`, ...empty });
    }
    await window.__fenmyr.openHome('all');
  }, roots);
  await still(page);
  await askDelete('Acme')(page);
};

const unlink: Step = async page => {
  await close(page);
  await head(page, 'Acme').click({ button: 'right' });
  await page.click('#rowMenu [data-m="repo"]');
  await page.waitForSelector('.rl-body [data-a="unlink"]:not([disabled])');
  await page.click('.rl-body [data-a="unlink"]');
  await page.waitForSelector('.rl-body [data-a="unlinkYes"]');
  await still(page);
};

const publicNote: Step = async page => {
  await close(page);
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
  await page.evaluate(() => window.__fenmyr.openHome('project:site'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.locator('#prGit.on [data-git="commit"]').waitFor();
  await page.click('#prGit [data-git="commit"]');
  await page
    .locator('#mcList .mc-msg.myra')
    // a base that sees nothing to commit says so in place of the question
    .filter({ hasText: /^(Commit |There’s nothing new)/ })
    .waitFor();
  await quiet(page);
};

const states: [string, Step][] = [
  ['delete', setUp],
  ['delete-unpushed', askDelete('Shop')],
  ['unlink', unlink],
  ['public', publicNote],
];
export const LEAVE_GROUPS: Record<string, Group> = {
  leave: { env, width: 1440, states },
  'leave-dark': { env, width: 1440, settings: { theme: 'dark' }, states },
};
