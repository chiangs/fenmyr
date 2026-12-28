// Linking a repo is off when the page is on Windows: the project menu's Repo… dialog, and what asks for a repo first, say
// so and offer nothing but Close. It closes with a click, with Enter on the button it opens on, and with Escape.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { showBoards } from './support/prototype.ts';
import { still } from './support/settled.ts';

const l = await launch({ claude: true });
const { page } = l;
const dialog = () =>
  page.evaluate(() => {
    const d = document.querySelector('.tdlg');
    return d
      ? {
          title: d.querySelector('h3')?.textContent,
          words: [...d.querySelectorAll('p')].map(p => p.textContent),
          controls: [...d.querySelectorAll('button, input, select, a')].map(b => b.textContent),
          focused: document.activeElement?.textContent,
        }
      : null;
  });
const choose = async (item: 'repo' | 'protoFolder') => {
  await page.locator('#boards .node.project .node-head', { hasText: 'Acme' }).click({ button: 'right' });
  await page.click(`#rowMenu [data-m="${item}"]`);
  await page.waitForSelector('.tdlg');
  await still(page);
};
const off = {
  title: 'Repo for “Acme”',
  words: ['Linking a project to a repo doesn’t work on Windows yet. It’s planned for a later beta.'],
  controls: ['Close'],
  focused: 'Close',
};

try {
  await page.evaluate(async () => {
    Object.assign(window.Fenmyr, { platform: 'windows' });
    await window.Fenmyr.saveFolders({ projects: [{ id: 'p1', name: 'Acme', open: true }], folders: [], order: {} });
    await window.__fenmyr.refreshBoards();
  });
  await showBoards(page);

  await choose('repo');
  assert.deepStrictEqual(await dialog(), off, 'the project menu says linking is off, with one way out');
  await page.click('.tdlg button');
  assert.strictEqual(await dialog(), null, 'Close closes it');

  await choose('protoFolder');
  assert.deepStrictEqual(await dialog(), off, 'New prototyping folder, which needs a repo first, says the same');
  await page.keyboard.press('Enter');
  assert.strictEqual(await dialog(), null, 'Enter closes it');

  await choose('repo');
  await page.keyboard.press('Escape');
  assert.strictEqual(await dialog(), null, 'and so does Escape');

  const said = await page.evaluate(() => document.body.innerText);
  assert.doesNotMatch(said, /to a repo first/, 'Myra doesn’t ask for a repo beside a dialog that has none');

  // linked on another computer, and the library copied here
  await page.evaluate(async () => {
    const acme = { id: 'p1', name: 'Acme', open: true, repo: { path: '/home/other/acme' } };
    await window.Fenmyr.saveFolders({ projects: [acme], folders: [], order: {} });
    await window.__fenmyr.refreshBoards();
  });
  await choose('repo');
  const linked = await dialog();
  assert.strictEqual(linked?.words[0], off.words[0], 'a project that is linked already is told the same');
  assert.deepStrictEqual(linked?.controls, ['Cancel', 'Unlink'], 'and can only let go of its repo');
  await page.click('.tdlg [data-a="back"]');
  assert.strictEqual(await dialog(), null, 'Cancel closes it');
  await choose('repo');
  await page.click('.tdlg [data-a="unlinkYes"]');
  await page.waitForFunction(() => !document.querySelector('.tdlg'));
  await choose('repo');
  assert.deepStrictEqual(await dialog(), off, 'Unlink lets go of it');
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
