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

const states: [string, Step][] = [
  ['board', board],
  ['home', home('project:vp')],
  ['all', home('all')],
];
export const PROJECT_GROUPS: Record<string, Group> = {
  'project-git': { proto: true, width: 1440, states },
  'project-git-dark': { proto: true, width: 1440, settings: { theme: 'dark' }, states: [['board', board]] },
};
