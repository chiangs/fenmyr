// The git bar is read again from several places at once (the board opening, the preview starting, a fetch landing), and
// git can answer them out of order. Only the newest answer may draw: an older one put back the counts from before a
// fetch and closed the More menu someone had just opened, which is how tests/sync.ts lost its Pull button.
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { repo } = freshRepo('fenmyr-gitbar-order-');
const l = await launch();
const { page } = l;
const c = checks();

try {
  await openPrototype(page, repo);
  await page.locator('#prGit .pg-branch').waitFor();
  await quiet(page);

  await c.check('an older answer that lands last leaves the bar and its open menu alone', async () => {
    await page.evaluate(() => {
      const real = window.Fenmyr.gitStatus;
      let asked = 0;
      window.Fenmyr.gitStatus = async path => {
        // counted as it is asked, not as git answers, which can be in either order
        const first = ++asked === 1,
          s = await real(path);
        // sleeps on purpose: the first read answers after the second, as a slow git status does under load
        if (first) await new Promise(done => setTimeout(done, 400));
        return s.kind === 'repo' ? { ...s, branch: first ? 'older' : 'newer' } : s;
      };
      dispatchEvent(new Event('focus'));
      dispatchEvent(new Event('focus'));
    });
    await page.locator('#prGit .pg-branch', { hasText: 'newer' }).waitFor();
    await page.click('#prGit [data-git="more"]');
    await page.locator('#rowMenu[aria-labelledby="pgWhere"]').waitFor();
    // the older read's timer is counted, so this waits for it to land
    await quiet(page);
    const branch = await page.locator('#prGit .pg-branch').textContent();
    if (branch !== 'newer') throw new Error(`the bar shows the older answer's branch: ${branch}`);
    if (!(await page.locator('#rowMenu[aria-labelledby="pgWhere"]').isVisible()))
      throw new Error('the older answer closed the More menu');
  });

  c.done();
} finally {
  await l.close();
}
