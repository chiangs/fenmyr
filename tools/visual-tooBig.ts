import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { quiet, still } from '../tests/support/settled.ts';
import type { Group, Step } from './visual-myra.ts';

// A picture too big for a linked project's repo (#518). On a computer it wasn't added on, the repo holds the note left
// in its place and the picture card says why the picture isn't there. The commit question names it with its board, and
// names the boards joining the repo for the first time with the line on Not synced. Settings, General says where boards
// are kept. A base without the limit shows the card empty and the question without those lines.
// One folder per checkout, as visual-proto.ts does, so both sides show the same repo name.
const parent = path.join(
  os.tmpdir(),
  `fenmyr-visual-big-${createHash('sha256')
    .update(import.meta.dirname)
    .digest('hex')
    .slice(0, 8)}`,
);
const picture = {
  id: 'vpic',
  type: 'image' as const,
  x: 120,
  y: 120,
  w: 320,
  h: 240,
  src: 'fenmyrmedia://media/big.png',
};

const card: Step = async page => {
  const repo = path.join(parent, 'acme');
  fs.rmSync(repo, { recursive: true, force: true });
  fs.mkdirSync(path.join(repo, 'fenmyr', 'media'), { recursive: true });
  execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
  // what the other computer committed in the picture's place
  fs.writeFileSync(path.join(repo, 'fenmyr', 'media', 'big.png.too-big'), 'This picture is over 25 MB.\n');
  await page.evaluate(
    async ({ repo, picture }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'vp', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [
          { id: 'vns', name: 'Not synced', project: 'vp', kind: 'notSynced', open: true },
          { id: 'vf', name: 'Ideas', project: 'vp', open: true },
        ],
        order: {},
      });
      const empty = { wires: [], tray: [] };
      await window.Fenmyr.save({ id: 'vplan', name: 'Plan', folder: 'vf', cards: [], ...empty });
      await window.Fenmyr.save({ id: 'vbig', name: 'Big picture', folder: 'vf', cards: [picture], ...empty });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('vbig');
    },
    { repo, picture },
  );
  // the card is drawn again once the host says why its picture didn't load
  await page
    .locator('#cards [data-id="vpic"] .img-gone')
    .waitFor({ timeout: 5000 })
    .catch(() => null);
  await still(page);
};

const openChat = async (page: Page) => {
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
  await still(page);
};
const commit: Step = async page => {
  await openChat(page);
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

const settings: Step = async page => {
  await page.keyboard.press('Escape');
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="general"]');
  await still(page);
};

const states: [string, Step][] = [
  ['card', card],
  ['commit', commit],
  ['settings', settings],
];
export const TOO_BIG_GROUPS: Record<string, Group> = {
  'too-big': { width: 1440, states },
  'too-big-dark': { width: 1440, settings: { theme: 'dark' }, states },
};
