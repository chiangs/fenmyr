// The git bar is drawn again whenever what git says of the repo changes, and that can happen while its More menu is open:
// another program writes a file, a board of the project is saved into the repo, a build or a fetch lands. The menu stays
// open under the pointer then, and its Push still works, unless what it offers changed. Before, every redraw closed it,
// which is how tests/build.ts lost Push main to GitHub between finding it and pressing it.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { freshRepo, ignoreNewBoards, openPrototype } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-git-more-');
const git = (...a: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...a]).toString();
git('commit', '-q', '--allow-empty', '-m', 'Start');
const bare = path.join(work, 'github.git');
execFileSync('git', ['init', '-q', '--bare', bare]);
git('remote', 'add', 'origin', bare);

const l = await launch();
const { page } = l;
const c = checks();
const MENU = '#rowMenu[aria-labelledby="pgWhere"]';

// the words of the bar's second line with their tips, which change as files in the repo do
const state = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#prGit .pg-state [data-tip]')]
      .map(s => s.getAttribute('data-tip') ?? '')
      .join(' / '),
  );
// another program writes a file in the repo and the person comes back to the window, which reads the repo again
async function changeTheRepo(file: string) {
  const before = await state();
  fs.writeFileSync(path.join(repo, file), 'written while More was open\n');
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.waitForFunction(was => {
    const now = [...document.querySelectorAll('#prGit .pg-state [data-tip]')].map(
      s => s.getAttribute('data-tip') ?? '',
    );
    return now.join(' / ') !== was;
  }, before);
  await quiet(page);
}
// the open menu, marked so a menu opened again in its place isn't taken for it
const markMenu = () =>
  page.evaluate(m => {
    const el = document.querySelector<HTMLElement>(m);
    if (el) el.dataset.mark = 'first';
  }, MENU);
const sameMenu = () => page.evaluate(m => document.querySelector<HTMLElement>(m)?.dataset.mark === 'first', MENU);
const lastMyra = () =>
  page.evaluate(() => [...document.querySelectorAll('#mcList .mc-msg.myra')].pop()?.textContent ?? '');

try {
  await ignoreNewBoards(page);
  await openPrototype(page, repo);
  await page.locator('#prGit .pg-state', { hasText: 'Not pushed yet' }).waitFor();
  await quiet(page);

  await c.check('More stays open while the bar is drawn again, and its Push still works', async () => {
    await page.click('#prGit [data-git="more"]');
    await page.locator(MENU).waitFor();
    await markMenu();
    await changeTheRepo('notes.md');
    await eventually(sameMenu, true, { label: 'the More menu that was open' });
    await page.locator(`${MENU} button`, { hasText: 'Push main to GitHub' }).click({ timeout: 5000 });
    await eventually(async () => /^Push main of acme to /.test(await lastMyra()), true, {
      label: 'Myra asking before the push',
    });
  });

  await c.check('a keyboard user in the menu stays there, and Escape takes them back to More', async () => {
    await page.focus('#prGit [data-git="more"]');
    await page.keyboard.press('Enter');
    await page.locator(MENU).waitFor();
    await changeTheRepo('todo.md');
    await eventually(() => page.evaluate(m => document.activeElement?.closest(m) !== null, MENU), true, {
      label: 'whether the keyboard is still in the menu',
    });
    await page.keyboard.press('Escape');
    await eventually(
      () =>
        page.evaluate(() =>
          document.activeElement instanceof HTMLElement ? (document.activeElement.dataset.git ?? '') : '',
        ),
      'more',
      { label: 'the button the keyboard is on once the menu is closed' },
    );
  });

  await c.check('a menu whose items changed closes', async () => {
    await page.click('#prGit [data-git="more"]');
    await page.locator(MENU).waitFor();
    git('remote', 'remove', 'origin');
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await page.locator('#prGit .pg-state', { hasText: 'Not on GitHub' }).waitFor();
    await quiet(page);
    await eventually(() => page.locator(MENU).count(), 0, { label: 'menus offering a push to a remote that is gone' });
  });

  c.done();
} finally {
  await l.close();
}
