import type { Page } from 'playwright';
import { still } from '../tests/support/settled.ts';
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

// "Keep in the repo" on a folder's menu (#518): an ordinary folder joins the project, then its menu, the prototyping
// folder's locked line, the question when the project's GitHub copy may be public, and the one unticking asks. A base
// without the line shows the menu without it.
const folderMenu = async (page: Page, name: string) => {
  await page.keyboard.press('Escape');
  await page
    .locator('#boards .node.folder .fname', { hasText: new RegExp(`^${name}$`) })
    .first()
    .click({ button: 'right' });
  await page.locator('#rowMenu').waitFor();
};
const tickMenu: Step = async page => {
  await page.evaluate(async () => {
    const lib = await window.Fenmyr.folders();
    if (typeof lib !== 'object' || lib === null || !('folders' in lib) || !Array.isArray(lib.folders)) return;
    lib.folders.push({ id: 'vn', name: 'Notes', project: 'vp', open: true });
    await window.Fenmyr.saveFolders(lib);
    await window.__fenmyr.refreshBoards();
  });
  await still(page);
  await folderMenu(page, 'Notes');
};
const tickLocked: Step = page => folderMenu(page, 'Prototypes');
const tickAsk: Step = async page => {
  await page.keyboard.press('Escape');
  await page.evaluate(async () => {
    const lib = await window.Fenmyr.folders();
    if (typeof lib !== 'object' || lib === null || !('projects' in lib) || !Array.isArray(lib.projects)) return;
    for (const p of lib.projects)
      if (p.id === 'vp') p.repo = { ...p.repo, github: { owner: 'acme', name: 'site', account: 'nobody-here' } };
    await window.Fenmyr.saveFolders(lib);
    await window.__fenmyr.refreshBoards();
  });
  await still(page);
  await folderMenu(page, 'Notes');
  const keep = page.locator('#rowMenu [data-m="repoKeep"]');
  if (await keep.count()) {
    await keep.click();
    await page.locator('#rowMenu .rm-q').waitFor();
  }
};
// from the question above: keep it, then the question that unticking asks
const tickOff: Step = async page => {
  const yes = page.locator('#rowMenu [data-m="repoKeepYes"]');
  if (!(await yes.count())) return;
  await yes.click();
  await page.locator('#rowMenu').waitFor({ state: 'detached' });
  await folderMenu(page, 'Notes');
  await page.locator('#rowMenu [data-m="repoKeep"]').click();
  await page.locator('#rowMenu .rm-q').waitFor();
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

const states: [string, Step][] = [
  ['board', board],
  ['home', home('project:vp')],
  ['all', home('all')],
  ['tick-menu', tickMenu],
  ['tick-locked', tickLocked],
  ['tick-ask', tickAsk],
  ['tick-off', tickOff],
  ['repo-tip', repoTip],
];
export const PROJECT_GROUPS: Record<string, Group> = {
  'project-git': { proto: true, width: 1440, states },
  'project-git-dark': {
    proto: true,
    width: 1440,
    settings: { theme: 'dark' },
    states: [
      ['board', board],
      ['repo-tip', repoTip],
    ],
  },
};
