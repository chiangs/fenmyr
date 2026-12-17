import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { ghStandIn } from '../tests/support/ghStandIn.ts';
import type { Group, Step } from './visual-myra.ts';

// The Repo… dialog of a project with two boards: the folder it suggests, the account's repos to get from GitHub (gh
// stood in for), the question before a public one, and the screen for a repo folder that is gone. A base without them
// shows the screens it has, and its steps leave the screen as it is.
const bin = path.join(os.tmpdir(), 'fenmyr-visual-gh');
const env = { PATH: `${bin}:${process.env.PATH ?? ''}` };

const openRepo = async (page: Page, name: string) => {
  await page.evaluate(name => {
    document.querySelector('.rl-body')?.closest('.tdlg-wrap')?.remove();
    const head = [...document.querySelectorAll('#boards .node.project .node-head')].find(
      h => h.querySelector('.fname')?.textContent === name,
    );
    head?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
    document.querySelector<HTMLElement>('#rowMenu [data-m="repo"]')?.click();
  }, name);
  await page.waitForFunction(() => !!document.querySelector('.rl-body button:not([disabled])'));
};
const tap =
  (selector: string, then: string): Step =>
  async page => {
    if (!(await page.locator(selector).count())) return;
    await page.click(selector);
    await page.waitForSelector(then);
    await page.waitForFunction(() => !!document.querySelector('.rl-body button:not([disabled])'));
  };

const states: [string, Step][] = [
  [
    'start',
    async page => {
      ghStandIn(bin, path.join(bin, 'github'), 'ann-lee', [
        { owner: 'ann-lee', name: 'acme', private: true },
        { owner: 'ann-lee', name: 'website', private: false },
        { owner: 'ann-lee', name: 'reading-notes', private: true },
      ]);
      await page.evaluate(async () => {
        await window.Fenmyr.saveFolders({
          projects: [
            { id: 'vp', name: 'Acme', open: true },
            { id: 'vg', name: 'Old Acme', open: true, repo: { path: '/nowhere/old-acme' } },
          ],
          folders: [{ id: 'vf', name: 'Ideas', project: 'vp', open: true }],
          order: { vf: ['vb1', 'vb2'] },
        });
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
      });
      await openRepo(page, 'Acme');
    },
  ],
  ['github', tap('.rl-body [data-a="fromGitHub"]', '.rl-repo')],
  ['public', tap('.rl-repo:has-text("ann-lee/website")', '.rl-body [data-a="publicYes"]')],
  ['gone', async page => openRepo(page, 'Old Acme')],
];

export const LINK_GROUPS: Record<string, Group> = {
  link: { env, states },
  'link-dark': { env, settings: { theme: 'dark' }, states },
};
