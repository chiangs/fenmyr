// The next git step is a lit button on the git bar (#1177): Push once something is committed, Pull while GitHub is ahead,
// and neither when there is nothing to do or nowhere to push. Myra's line after a commit names the same step, and the
// buttons work from the keyboard and fit the narrowest chat.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { barButtons, barSays, comeBack, countCalls, linkedRepo, openLinked } from './support/linkedProject.ts';
import { quiet, still } from './support/settled.ts';

const { repo, github, git, otherPushes } = linkedRepo('fenmyr-next-step-');
const l = await launch();
const { page } = l;
const heard = (text: string) => page.locator('#mcList .mc-msg.myra', { hasText: text }).last().waitFor();
const tap = async (label: RegExp) => {
  await still(page);
  await page.locator('#mcList .m-acts button', { hasText: label }).last().click();
};
const change = (name: string) =>
  page.evaluate(async name => {
    await window.Fenmyr.save({ id: name, name, folder: 'kept', cards: [], wires: [], tray: [] });
    await window.__fenmyr.refreshBoards();
  }, name);
const commit = async () => {
  await page.click('#prGit [data-git="commit"]');
  await tap(/^Commit$/);
  await barSays(page, /everything committed/);
};
const focused = () =>
  page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.dataset.git : ''));
const c = checks();

try {
  await openLinked(page, repo);
  await quiet(page);

  await c.check('a repo that isn’t on GitHub offers no step', async () => {
    await commit();
    await heard('Committed. This version is in the history now ✦');
    assert.deepEqual(await barButtons(page), ['Commit', 'More']);
  });

  await c.check('a branch GitHub doesn’t have yet is there to push, and Push asks first', async () => {
    git(repo, 'remote', 'add', 'origin', github);
    await comeBack(page);
    await barSays(page, /Not pushed yet$/);
    assert.deepEqual(await barButtons(page), ['Push', 'Commit', 'More']);
    await page.dblclick('#prGit [data-git="push"]');
    await quiet(page);
    assert.equal(
      await page.locator('#mcList .m-acts button', { hasText: /^Push main to / }).count(),
      1,
      'a double press asks once',
    );
    await tap(/^Push main to /);
    await barSays(page, /GitHub has every commit$/);
    assert.deepEqual(await barButtons(page), ['Commit', 'More']);
    assert.equal(git(github, 'rev-parse', 'main'), git(repo, 'rev-parse', 'HEAD'));
  });

  await c.check('a commit brings Push, and Myra says it comes next', async () => {
    await change('second');
    await barSays(page, /not committed · GitHub has every commit$/);
    assert.deepEqual(await barButtons(page), ['Commit', 'More'], 'nothing to push before the commit');
    await commit();
    await heard('Next, push it to GitHub ✦');
    assert.deepEqual(await barButtons(page), ['Push', 'Commit', 'More']);
  });

  await c.check('while a board waits to be reviewed, Myra doesn’t say to push', async () => {
    await change('held');
    await page.evaluate(async () => {
      const real = window.Fenmyr.list;
      Reflect.set(window, '__list', real);
      window.Fenmyr.list = async () => (await real()).map(b => (b.id === 'second' ? { ...b, clashes: 1 } : b));
      await window.__fenmyr.refreshBoards();
    });
    await barSays(page, /not committed/);
    await commit();
    const lines = await page.locator('#mcList .mc-msg.myra', { hasText: 'Committed.' }).allTextContents();
    assert.match(lines.at(-1) ?? '', /in the history now ✦/);
    await page.evaluate(async () => {
      window.Fenmyr.list = Reflect.get(window, '__list');
      await window.__fenmyr.refreshBoards();
    });
    await quiet(page);
  });

  await c.check('with commits on both sides Pull comes first, and Myra says so', async () => {
    otherPushes('theirs.txt');
    git(repo, 'fetch', '-q');
    await comeBack(page);
    await barSays(page, /2 commits to push · 1 to pull$/);
    assert.deepEqual(await barButtons(page), ['Pull 1', 'Commit', 'More']);
    await change('third');
    await barSays(page, /not committed/);
    await commit();
    await heard('GitHub has newer commits, so pull those next, then push ✦');
  });

  await c.check('two buttons fit the narrowest chat, where the branch gives way', async () => {
    git(repo, 'branch', '-m', 'a-branch-with-a-long-name-of-its-own');
    await comeBack(page);
    await page.locator('#prGit .pg-branch', { hasText: 'a-branch' }).waitFor();
    const fits = await page.evaluate(() => {
      const el = document.getElementById('prGit');
      if (!el) return null;
      el.style.width = '280px';
      const right = el.getBoundingClientRect().right;
      const boxes = [...el.querySelectorAll('button')].map(b => b.getBoundingClientRect());
      const out = {
        inside: boxes.every(b => b.right <= right),
        oneRow: new Set(boxes.map(b => Math.round(b.top + b.height / 2))).size === 1,
        words: [...el.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth + 1),
        branch: (el.querySelector('.pg-branch')?.getBoundingClientRect().width ?? 0) > 30,
      };
      el.style.width = '';
      return out;
    });
    assert.deepEqual(fits, { inside: true, oneRow: true, words: true, branch: true });
    git(repo, 'branch', '-m', 'main');
    await comeBack(page);
    await page.locator('#prGit .pg-branch', { hasText: /^main$/ }).waitFor();
    await quiet(page);
  });

  await c.check('her Pull question keeps its buttons when the pull is turned away', async () => {
    const buttons = () =>
      page.evaluate(() =>
        [
          ...([...document.querySelectorAll('#mcList .mc-msg.myra')]
            .findLast(m => m.textContent?.startsWith('Pull 1 commit'))
            ?.querySelectorAll('.m-acts button') ?? []),
        ].map(b => b.textContent),
      );
    await page.evaluate(() => window.__fenmyr.applyMyra({ say: 'GitHub is ahead.', git: { action: 'pull' } }, 'q'));
    await eventually(buttons, ['Pull', 'Not now']);
    // the host is still building, which this window doesn't know, as after a reload
    await page.evaluate(() => {
      const real = window.Fenmyr.gitPull;
      window.Fenmyr.gitPull = async () => {
        window.Fenmyr.gitPull = real;
        return { kind: 'busy' };
      };
    });
    await tap(/^Pull$/);
    await page.waitForFunction(() => !window.__fenmyr.pendingOps().length);
    await quiet(page);
    assert.deepEqual(await buttons(), ['Pull', 'Not now']);
  });

  await c.check('on glass the lit button keeps its own ink', async () => {
    const ink = () =>
      page.evaluate(() => {
        const next = document.querySelector('#prGit .pg-next');
        return next ? getComputedStyle(next).color : '';
      });
    const plain = await ink();
    const glass = await page.evaluate(() => {
      const chat = document.getElementById('mChat'),
        next = document.querySelector('#prGit .pg-next'),
        had = chat?.classList.contains('vitre') ?? false;
      chat?.classList.add('vitre');
      chat?.style.setProperty('--vitre-ink', 'rgb(1, 2, 3)');
      const seen = next ? getComputedStyle(next).color : '';
      chat?.classList.toggle('vitre', had);
      chat?.style.removeProperty('--vitre-ink');
      return seen;
    });
    assert.ok(plain);
    assert.equal(glass, plain);
  });

  await c.check('Pull runs once however often it is pressed, then Commit has the focus', async () => {
    await page.evaluate(() => {
      const real = window.Fenmyr.gitPull;
      window.Fenmyr.gitPull = async o => {
        await new Promise<void>(go => Reflect.set(window, '__go', go));
        return real(o);
      };
    });
    const pulls = await countCalls(page, 'gitPull');
    const busy = (is: string) => page.locator(`#prGit [data-git="pull"][aria-busy="${is}"]`).waitFor();
    await page.focus('#prGit [data-git="pull"]');
    await page.keyboard.press('Enter');
    await busy('true');
    // a board saved meanwhile has the bar drawn again, with a new button
    await change('fourth');
    await barSays(page, /not committed/);
    await busy('true');
    await page.click('#prGit [data-git="pull"]');
    await page.focus('#prGit [data-git="pull"]');
    await page.evaluate(() => Reflect.get(window, '__go')());
    await page.locator('#prGit [data-git="push"]').waitFor();
    assert.equal(await focused(), 'commit');
    assert.equal(await pulls(), 1);
    assert.deepEqual(await barButtons(page), ['Push', 'Commit', 'More'], 'this computer’s commits are still to push');
    await quiet(page);
  });

  c.done();
} finally {
  await l.close();
}
