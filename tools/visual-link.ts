import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { ghStandIn, githubRepo, standInEnv } from '../tests/support/ghStandIn.ts';
import type { Group, Step } from './visual-myra.ts';

// The Repo… dialog of a project with two boards: the folder it suggests, the account's repos to get from GitHub (gh
// stood in for), the question before a public one, and the screen for a repo folder that is gone. Then a linked
// project's GitHub screen, the account's repos to use one already on GitHub, the refusal of one whose README the folder
// has too, and the question before a public one. Then New project's From GitHub, a repo a project here has already, and
// the question before a link takes boards out of the repo. A base without them shows the screens it has, and its steps
// leave the screen as it is.
const bin = path.join(os.tmpdir(), 'fenmyr-visual-gh'),
  github = path.join(bin, 'github'),
  linked = path.join(bin, 'acme-site'),
  held = path.join(bin, 'moved');
const env = standInEnv(bin, github);

const openRepo = async (page: Page, name: string) => {
  await page.evaluate(name => {
    document.querySelector('.rl-body')?.closest('.tdlg-wrap')?.remove();
    const head = [...document.querySelectorAll('#boards .node.project .node-head')].find(
      h => h.querySelector('.fname')?.textContent === name,
    );
    head?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
    document.querySelector<HTMLElement>('#rowMenu [data-m="repo"]')?.click();
  }, name);
  await page.waitForFunction(() => !!document.querySelector('.rl-body:not(:has([aria-busy])) button:not([disabled])'));
};
const tap =
  (selector: string, then: string): Step =>
  async page => {
    if (!(await page.locator(selector).count())) return;
    await page.click(selector);
    await page.waitForSelector(then);
    await page.waitForFunction(
      () => !!document.querySelector('.rl-body:not(:has([aria-busy])) button:not([disabled])'),
    );
  };

const LIBRARY = {
  projects: [
    { id: 'vp', name: 'Acme', open: true },
    { id: 'vg', name: 'Old Acme', open: true, repo: { path: '/nowhere/old-acme' } },
  ],
  folders: [{ id: 'vf', name: 'Ideas', project: 'vp', open: true }],
  order: { vf: ['vb1', 'vb2'] },
};

const WEBSITE = {
  id: 'vw',
  name: 'Website',
  open: true,
  repo: { path: '/nowhere/website', github: { owner: 'ann-lee', name: 'website', account: 'ann-lee' } },
};

const standIns = () => {
  fs.rmSync(github, { recursive: true, force: true });
  githubRepo(github, 'ann-lee', 'acme', { 'README.md': '# Acme\n' });
  ghStandIn(bin, github, 'ann-lee', [
    { owner: 'ann-lee', name: 'acme', private: true },
    { owner: 'ann-lee', name: 'website', private: false },
    { owner: 'ann-lee', name: 'reading-notes', private: true },
  ]);
};

// New project → From GitHub, where the build has that row
const newFromGitHub: Step = async page => {
  standIns();
  await page.evaluate(() => {
    document.querySelector('.rl-body')?.closest('.tdlg-wrap')?.remove();
    window.__fenmyr.openNewProject();
  });
  await tap('#npDlg .np-row:has-text("From GitHub")', '.rl-repo')(page);
};

const states: [string, Step][] = [
  [
    'start',
    async page => {
      standIns();
      await page.evaluate(async lib => {
        await window.Fenmyr.saveFolders(lib);
        for (const id of ['vb1', 'vb2'])
          await window.Fenmyr.save({
            id,
            name: id === 'vb1' ? 'Plan' : 'Sketches',
            folder: 'vf',
            cards: [],
            wires: [],
            tray: [],
          });
        await window.__fenmyr.refreshBoards();
      }, LIBRARY);
      await openRepo(page, 'Acme');
    },
  ],
  ['github', tap('.rl-body [data-a="fromGitHub"]', '.rl-repo')],
  ['public', tap('.rl-repo:has-text("ann-lee/website")', '.rl-body [data-a="publicYes"]')],
  ['gone', async page => openRepo(page, 'Old Acme')],
  [
    'linked-github',
    async page => {
      fs.rmSync(linked, { recursive: true, force: true });
      fs.mkdirSync(linked, { recursive: true });
      fs.writeFileSync(path.join(linked, 'README.md'), '# Acme site\n');
      const git = (...args: string[]) =>
        execFileSync('git', ['-C', linked, ...args], { env: { ...process.env, ...env } });
      git('init', '-q', '-b', 'main');
      git('add', '-A');
      git('commit', '-qm', 'start');
      const project = { id: 'vl', name: 'Acme site', open: true, repo: { path: linked } };
      await page.evaluate(
        async lib => {
          await window.Fenmyr.saveFolders(lib);
          await window.__fenmyr.refreshBoards();
        },
        { ...LIBRARY, projects: [...LIBRARY.projects, project] },
      );
      await openRepo(page, 'Acme site');
      await tap('.rl-body [data-a="github"]', '#rlAcct')(page);
    },
  ],
  ['use-list', tap('.rl-body [data-a="useExisting"]', '.rl-repo')],
  ['use-refused', tap('.rl-repo:has-text("ann-lee/acme")', '.rl-body [data-a="done"]')],
  [
    'use-public',
    async page => {
      await tap('.rl-body button:has-text("Choose another repo")', '.rl-repo')(page);
      await tap('.rl-repo:has-text("ann-lee/website")', '.rl-body [data-a="publicYes"]')(page);
    },
  ],
  ['new-github', newFromGitHub],
  [
    'new-linked-here',
    async page => {
      await page.evaluate(
        async lib => {
          await window.Fenmyr.saveFolders(lib);
          await window.__fenmyr.refreshBoards();
        },
        { ...LIBRARY, projects: [...LIBRARY.projects, WEBSITE] },
      );
      await tap('.rl-repo:has-text("ann-lee/website")', '.rl-body [data-a="openHolder"]')(page);
    },
  ],
  // last, since a base without the question links the project here
  [
    'leaving',
    async page => {
      fs.rmSync(held, { recursive: true, force: true });
      const board = (id: string, name: string, more: object) => ({ id, name, cards: [], wires: [], tray: [], ...more }),
        plan = board('vh1', 'Plan', { folder: 'vhf' }),
        inner = board('vh2', 'Costs', { parent: 'vh1' });
      for (const b of [plan, inner]) {
        const file = path.join(held, 'fenmyr/boards', `${b.id}.json`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(b));
      }
      const git = (...args: string[]) =>
        execFileSync('git', ['-C', held, ...args], { env: { ...process.env, ...env } });
      git('init', '-q', '-b', 'main');
      git('add', '-A');
      git('commit', '-qm', 'start');
      // the other computer renamed a board since, which the link then brings in
      const online = path.join(bin, 'moved.git');
      fs.rmSync(online, { recursive: true, force: true });
      git('clone', '-q', '--bare', held, online);
      git('remote', 'add', 'origin', online);
      git('push', '-q', '-u', 'origin', 'main');
      fs.writeFileSync(path.join(held, 'fenmyr/boards/vh2.json'), JSON.stringify({ ...inner, name: 'Costs in May' }));
      git('commit', '-qam', 'renamed');
      git('push', '-q');
      git('reset', '-q', '--hard', 'HEAD~1');
      await page.evaluate(
        async ({ lib, boards, dir }) => {
          await window.Fenmyr.saveFolders(lib);
          for (const b of boards) await window.Fenmyr.save(b);
          await window.__fenmyr.refreshBoards();
          Reflect.set(window.Fenmyr, 'repoPick', async () => dir);
        },
        {
          lib: {
            ...LIBRARY,
            projects: [...LIBRARY.projects, { id: 'vh', name: 'Moved', open: true }],
            folders: [
              ...LIBRARY.folders,
              { id: 'vhn', name: 'Not synced', project: 'vh', kind: 'notSynced', open: true },
              { id: 'vhf', name: 'Work', project: 'vh', open: true },
            ],
          },
          boards: [{ ...plan, folder: 'vhn' }, inner],
          dir: held,
        },
      );
      await openRepo(page, 'Moved');
      await tap('.rl-body [data-a="pick"]', '.rl-body [data-a="leaveKeep"], .rl-body [data-a="unlink"]')(page);
    },
  ],
  ['leaving-kept', tap('.rl-body [data-a="leaveKeep"]', '.rl-body [data-a="unlink"]')],
];

export const LINK_GROUPS: Record<string, Group> = {
  link: { env, states },
  'link-dark': { env, settings: { theme: 'dark' }, states },
  'link-phone': { env, phone: true, states: [['new-github', newFromGitHub]] },
};
