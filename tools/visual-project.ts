import type { Page } from 'playwright';
import { quiet, still } from '../tests/support/settled.ts';
import type { Group, Step } from './visual-myra.ts';

// A linked project away from its prototype: the git bar in Myra's chat on an ordinary board and on the project's Home,
// and the mark after the project's name. The prototype's new files are what waits to be committed. The base has the
// ordinary board without the bar and the mark.
const openChat = async (page: Page) => {
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
  await still(page);
};
const board: Step = async page => {
  // a menu the step before left open would cover the list and the mark's tooltip
  await page.keyboard.press('Escape');
  await page.evaluate(async () => {
    await window.Fenmyr.save({ id: 'vplan', name: 'Plan', folder: 'vf', cards: [], wires: [], tray: [] });
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('vplan');
  });
  await page.waitForFunction(() => !document.body.classList.contains('proto'));
  await openChat(page);
};
const home =
  (at: string): Step =>
  async page => {
    await page.evaluate(at => window.__fenmyr.openHome(at), at);
    await still(page);
  };

// The project's Not synced folder (#518), first in the board list and on Home: pointed at, it shows only +, and its
// menu has no Rename, Move to or Delete. A base without the folder points at the first folder instead.
const firstFolder = '#boards .node.project > .node-body > .node.folder > .node-head';
const notSyncedHover: Step = async page => {
  if (await page.locator('#home.on').count()) await page.click('#homeClose');
  await board(page);
  await page.hover(firstFolder);
  await still(page);
};
const notSyncedMenu: Step = async page => {
  await page.keyboard.press('Escape');
  await page.locator(firstFolder).first().click({ button: 'right' });
  await page.locator('#rowMenu').waitFor();
  await still(page);
};

// the tooltip of the mark after the project's name, pointed at; a base whose mark has none shows the board
const repoTip: Step = async page => {
  await board(page);
  await page.hover('#boards .repo-mark');
  await page.waitForFunction(() => {
    const mark = document.querySelector('#boards .repo-mark');
    return !mark?.hasAttribute('data-tip') || getComputedStyle(mark, '::after').opacity === '1';
  });
};

// The repo's boards that couldn't all be put back after a pull: the bar says so, with Show folder. Only a put back that
// failed makes such a folder, so the page is told of one. A base without the line shows the bar as it was.
const keptAside: Step = async page => {
  await board(page);
  await page.mouse.move(1, 1);
  await page.evaluate(() => {
    const root = document.getElementById('prGit')?.dataset.root ?? '';
    window.Fenmyr.keptAside = async () => [{ name: 'kept', kind: 'repoBoards', at: 1, root, path: `${root}/kept` }];
    window.dispatchEvent(new Event('focus'));
  });
  await quiet(page);
};

// A commit GitHub doesn't have, so Push is lit on the bar. Git is told what to say, since the group's repo has no remote.
// A base without the button shows its bar with only Commit.
const nextStep: Step = async page => {
  await board(page);
  await page.mouse.move(1, 1);
  await page.evaluate(() => {
    const real = window.Fenmyr.gitStatus,
      remotes = [{ name: 'origin', url: 'https://github.com/ann/acme.git' }];
    window.Fenmyr.gitStatus = async path => {
      const s = await real(path);
      return s.kind === 'repo' ? { ...s, head: s.head ?? 'a1', upstream: 'origin/main', ahead: 1, remotes } : s;
    };
    window.dispatchEvent(new Event('focus'));
  });
  await page.locator('#prGit .pg-state', { hasText: '1 commit to push' }).waitFor();
  await quiet(page);
};

const states: [string, Step][] = [
  ['board', board],
  ['home', home('project:vp')],
  ['all', home('all')],
  ['not-synced-hover', notSyncedHover],
  ['not-synced-menu', notSyncedMenu],
  ['repo-tip', repoTip],
  ['kept-aside', keptAside],
  ['next-step', nextStep],
];
export const PROJECT_GROUPS: Record<string, Group> = {
  'project-git': { proto: true, width: 1440, states },
  'project-git-dark': {
    proto: true,
    width: 1440,
    settings: { theme: 'dark' },
    states: [
      ['board', board],
      ['home', home('project:vp')],
      ['not-synced-hover', notSyncedHover],
      ['not-synced-menu', notSyncedMenu],
      ['repo-tip', repoTip],
      ['kept-aside', keptAside],
      ['next-step', nextStep],
    ],
  },
};
