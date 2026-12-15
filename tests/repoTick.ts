// "Keep in the repo" on a folder's row menu (#518): a folder in a project with a repo has it; ticking asks first when
// the repo is on GitHub and may be public, unticking says what stays in git's history, and a prototyping folder shows
// it ticked and can't be unticked.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { stored } from './support/library.ts';
import { still } from './support/settled.ts';

const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-tick-')),
  other = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-tick-'));
const note = { id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 120, body: 'Hi' };
const l = await launch({ boards: [{ id: 'b', name: 'B', cards: [note] }], open: 'b' });
const { page } = l;
await page.evaluate(
  async ([r, o]) => {
    await Fenmyr.saveFolders({
      projects: [
        {
          id: 'p',
          name: 'Online',
          open: true,
          repo: { path: r, github: { owner: 'someone', name: 'site', account: 'nobody-here' } },
        },
        { id: 'q', name: 'Local', open: true, repo: { path: o } },
        { id: 'r', name: 'Plain', open: true },
      ],
      folders: [
        { id: 'f', name: 'Plans', project: 'p' },
        { id: 'code', name: 'Code', project: 'p', kind: 'prototyping' },
        { id: 'g', name: 'Notes', project: 'q' },
        { id: 'h', name: 'Loose', project: 'r' },
      ],
      order: {},
    });
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openHome('all');
  },
  [repo, other] as const,
);
await still(page);

const menu = page.locator('#rowMenu');
const open = async (name: string) => {
  await page.keyboard.press('Escape');
  await page
    .locator('#boards .node.folder .fname', { hasText: new RegExp(`^${name}$`) })
    .first()
    .click({ button: 'right' });
  await menu.waitFor();
};
const keep = menu.locator('[data-m="repoKeep"]');
const tick = async (id: string) => (await stored(page)).folders.find(f => f.id === id)?.repo;
const c = checks();

await c.check('a folder in a project with no repo has no tick', async () => {
  await open('Loose');
  assert.strictEqual(await keep.count(), 0);
});
await c.check('ticking a folder whose repo may be public asks first, and Cancel ticks nothing', async () => {
  await open('Plans');
  assert.strictEqual(await keep.textContent(), 'Keep in the repo');
  await keep.click();
  await menu.locator('.rm-q').waitFor();
  assert.match((await menu.textContent()) ?? '', /someone\/site on GitHub when you push\. If that repo is public/);
  await menu.locator('[data-m="no"]').click();
  assert.strictEqual(await tick('f'), undefined);
});
await c.check('Keep in the repo ticks it, and the menu then says so', async () => {
  await open('Plans');
  await keep.click();
  await menu.locator('[data-m="repoKeepYes"]').click();
  await page.waitForFunction(() => !document.getElementById('rowMenu'));
  assert.strictEqual(await tick('f'), true);
  await open('Plans');
  assert.strictEqual(await keep.textContent(), '✓ Kept in the repo');
});
await c.check('unticking says its boards stay in Fenmyr and in git’s history', async () => {
  await keep.click();
  assert.match(
    (await menu.textContent()) ?? '',
    /They stay in Fenmyr, and earlier versions stay in the repo’s history/,
  );
  await menu.locator('[data-m="repoKeepYes"]').click();
  await page.waitForFunction(() => !document.getElementById('rowMenu'));
  assert.strictEqual(await tick('f'), false);
});
await c.check('a repo with no GitHub copy is ticked at once', async () => {
  await open('Notes');
  await keep.click();
  await page.waitForFunction(() => !document.getElementById('rowMenu'));
  assert.strictEqual(await tick('g'), true);
});
await c.check('a prototyping folder shows it ticked, and can’t be unticked', async () => {
  await open('Code');
  assert.strictEqual(await keep.textContent(), '✓ Kept in the repo');
  assert.strictEqual(await keep.isDisabled(), true);
  assert.match((await keep.getAttribute('title')) ?? '', /always are/);
});

await l.close();
c.done();
for (const d of [repo, other]) fs.rmSync(d, { recursive: true, force: true });
