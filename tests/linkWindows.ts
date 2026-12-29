// The project menu's Repo… dialog on Windows offers to link, as it does elsewhere, a prototyping folder asks
// for a repo first, and Settings says what to do about a
// Claude Code installed with npm, which can't be started there.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { showBoards } from './support/prototype.ts';
import { still } from './support/settled.ts';

const l = await launch({ claude: true });
const { page } = l;
const choose = async (item: 'repo' | 'protoFolder') => {
  await page.locator('#boards .node.project .node-head', { hasText: 'Acme' }).click({ button: 'right' });
  await page.click(`#rowMenu [data-m="${item}"]`);
  await page.waitForSelector('.tdlg');
  await still(page);
};

try {
  await page.evaluate(async () => {
    Object.assign(window.Fenmyr, { platform: 'windows' });
    await window.Fenmyr.saveFolders({ projects: [{ id: 'p1', name: 'Acme', open: true }], folders: [], order: {} });
    await window.__fenmyr.refreshBoards();
  });
  await showBoards(page);
  await choose('repo');
  await page.waitForSelector('.tdlg [data-a="pick"], .tdlg [data-a="useSuggested"]');
  assert.strictEqual(await page.textContent('.tdlg h3'), 'Repo for “Acme”');
  assert.doesNotMatch((await page.textContent('.tdlg')) ?? '', /on Windows yet/, 'linking is offered');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.tdlg', { state: 'detached' });

  await choose('protoFolder');
  assert.strictEqual(await page.textContent('.tdlg h3'), 'Repo for “Acme”', 'New prototyping folder asks for a repo');
  assert.match((await page.textContent('#mSay')) ?? '', /Link “Acme” to a repo first/);
  await page.keyboard.press('Escape');

  // npm's Claude Code, which can't be started here: the row says what to do in place of opening the guide
  await page.evaluate(() => {
    window.Fenmyr.connections = async () => ({
      claude: false,
      mobbin: false,
      higgsfield: false,
      claudeWhy: 'Install the native one',
    });
  });
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="connections"]');
  await page.click('#recheck');
  await page.locator('#conns button', { hasText: 'Set up' }).click();
  await page.getByText('Install the native one').first().waitFor();
  console.log('LINK WINDOWS OK');
} finally {
  await l.close();
}
