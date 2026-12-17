// What tests/twoComputers.ts does on each computer: git with no config of the person's, a copy of the app whose hourly
// fetch runs when the test says, and what a person does in its git bar.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import type { Page } from 'playwright';
import { launch } from './launch.ts';
import { fromGitMenu } from './prototype.ts';
import { quiet } from './settled.ts';

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
export const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], { env })
    .toString()
    .trim();

// the hourly fetch, run when the test says an hour has passed
const HOURLY = () => {
  const real = window.setInterval.bind(window),
    hourly: (() => void)[] = [];
  Reflect.set(window, '__hourly', hourly);
  Reflect.set(window, 'setInterval', (run: () => void, ms?: number) => {
    if (ms === 60 * 60 * 1000) hourly.push(run);
    return real(run, ms);
  });
};
export const computer = (name: string, more: Record<string, string> = {}) =>
  launch({
    env: {
      GIT_AUTHOR_NAME: name,
      GIT_AUTHOR_EMAIL: 'x@e.st',
      GIT_COMMITTER_NAME: name,
      GIT_COMMITTER_EMAIL: 'x@e.st',
      ...more,
    },
    prepare: async context => {
      await context.addInitScript(HOURLY);
    },
  });

export const said = (page: Page) =>
  page.evaluate(() =>
    window.__fenmyr
      .said()
      .map(m => m.text)
      .join(' | '),
  );
export const until = async (page: Page, check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (await check()) return;
    await quiet(page, { motion: false });
  }
  assert.fail(`${what}: ${await said(page)}`);
};
export type Card = { id: string; x: number; body: string };
export const cardsOn = (page: Page) =>
  page.evaluate(() =>
    (window.__fenmyr.curBoard()?.cards ?? []).map(c => ({ id: c.id, x: c.x, body: 'body' in c ? (c.body ?? '') : '' })),
  );
export const card = async (page: Page, id: string): Promise<Card | undefined> =>
  (await cardsOn(page)).find(c => c.id === id);
const bar = async (page: Page) => (await page.locator('#prGit').textContent()) ?? '';

// the git bar is in Myra's chat
async function chatOpen(page: Page) {
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
}
// what a person does: commit the project, push it from the git menu and say yes
export async function commitAndPush(page: Page, root: string) {
  // after a pull, a commit made before it may be all there is; the bar's count says whether one is waiting
  await page.evaluate(
    root => window.Fenmyr.gitCommit({ root, scope: { kind: 'project' }, message: 'Work' }).catch(() => null),
    root,
  );
  // a redraw of the bar closes its menu, so the menu opens once the bar shows the commit
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await until(page, async () => /to push/.test(await bar(page)), 'the bar shows the commit');
  await chatOpen(page);
  await fromGitMenu(page, /Push main to GitHub/);
  await page.locator('#mcList .m-acts button.danger', { hasText: 'Push main to' }).last().click();
}
export const pushed = (page: Page, root: string, github: string) =>
  until(page, async () => git(github, 'rev-parse', 'main') === git(root, 'rev-parse', 'HEAD'), 'GitHub has it');
const hour = (page: Page) =>
  page.evaluate(() => {
    for (const run of Reflect.get(window, '__hourly')) run();
  });
// the hourly fetch, and again if it didn't reach GitHub, as the app would within the hour
export async function fetched(page: Page, root: string, github: string) {
  await hour(page);
  await until(
    page,
    async () => {
      if (git(root, 'rev-parse', 'origin/main') === git(github, 'rev-parse', 'main')) return true;
      await hour(page);
      return false;
    },
    'the fetch reached GitHub',
  );
}
export async function pull(page: Page) {
  const before = (await said(page)).split('Pulled.').length;
  await chatOpen(page);
  await until(page, async () => /to pull/.test(await bar(page)), 'the bar says what there is to pull');
  await fromGitMenu(page, /Pull \d+ from GitHub/);
  await until(page, async () => (await said(page)).split('Pulled.').length > before, 'it pulled');
}
// words typed into a note's body, as a person does, replacing what was there
export async function reword(page: Page, id: string, words: string) {
  await page.locator(`#cards [data-id="${id}"] .note-body`).dblclick();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(words);
  await page.keyboard.press('Escape');
  await quiet(page, { motion: false });
}

export const note = (id: string, x: number, ord: string, body: string) => ({
  id,
  type: 'note',
  x,
  y: 100,
  w: 200,
  h: 120,
  ord,
  title: id,
  body,
});
