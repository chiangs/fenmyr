// The question before a linked project is deleted shows at once and git's answer joins it. An answer that adds nothing
// leaves the buttons as they are, since a button drawn again between a press and its release loses the click.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet, rect } from './support/settled.ts';

const { repo } = freshRepo('fenmyr-delete-ask-');
const l = await launch();
const { page } = l;
const c = checks();
const cancel = '#rowMenu [data-m="no"]';

/** Asks to delete the project, with git's answer held until `answer()`. */
async function asked() {
  await page.evaluate(() => {
    const real = window.Fenmyr.gitStatus;
    window.Fenmyr.gitStatus = async path => {
      window.Fenmyr.gitStatus = real;
      const held = new Promise(done => addEventListener('git-answers', done, { once: true })),
        s = await real(path);
      await held;
      return s;
    };
  });
  await page.locator('#boards .node.project > .node-head').click({ button: 'right' });
  await page.click('#rowMenu [data-m="del"]');
  await page.locator(cancel).waitFor();
}
const answer = async () => {
  await page.evaluate(() => dispatchEvent(new Event('git-answers')));
  await quiet(page, { motion: false });
};

try {
  await page.evaluate(async root => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p', name: 'Acme', open: true, repo: { path: root } }],
      folders: [],
      order: {},
    });
    await window.__fenmyr.refreshBoards();
  }, repo);

  await c.check('a press on a button counts when git answers before it is let go', async () => {
    await asked();
    const r = await rect(page, cancel);
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await answer();
    await page.mouse.up();
    assert.strictEqual(await page.locator('#rowMenu').count(), 0, 'Cancel closed the question');
  });
  await c.check('what git adds still joins the question', async () => {
    execFileSync('git', ['-C', repo, 'remote', 'add', 'origin', 'https://github.com/ann/acme.git']);
    await asked();
    assert.doesNotMatch(await page.locator('#rowMenu').innerText(), /ann\/acme/);
    await answer();
    assert.match(await page.locator('#rowMenu').innerText(), /A copy may still be on GitHub at ann\/acme\./);
  });
} finally {
  await l.close();
}
c.done();
