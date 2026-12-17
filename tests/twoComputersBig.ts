// A picture too big for the repo, on two computers (#518): two copies of the app, each with its own data folder, and a
// bare repo standing for GitHub. A 30 MB picture on a repo board is committed and pushed from the first: the push goes
// through, and GitHub has the note the repo holds in its place but not the picture. The second reads the board in and
// its picture card says why the picture isn't there.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Launched, launch } from './support/launch.ts';
import { fromGitMenu } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-two-big-')));
const github = path.join(work, 'github.git'),
  repoA = path.join(work, 'a'),
  repoB = path.join(work, 'b');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (dir: string, ...args: string[]) =>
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
const computer = (name: string) =>
  launch({
    env: { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: 'x@e.st', GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: 'x@e.st' },
    prepare: async context => {
      await context.addInitScript(HOURLY);
    },
  });
const said = (page: Page) =>
  page.evaluate(() =>
    window.__fenmyr
      .said()
      .map(m => m.text)
      .join(' | '),
  );
const until = async (page: Page, check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (await check()) return;
    await quiet(page, { motion: false });
  }
  assert.fail(`${what}: ${await said(page)}`);
};
const bar = async (page: Page) => (await page.locator('#prGit').textContent()) ?? '';
async function chatOpen(page: Page) {
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
}
const hour = (page: Page) =>
  page.evaluate(() => {
    for (const run of Reflect.get(window, '__hourly')) run();
  });
async function fetched(page: Page, root: string) {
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

const note = { id: 'n1', type: 'note', x: 100, y: 100, w: 200, h: 120, ord: 'a1', title: 'n1', body: 'one' };
const picture = {
  id: 'p1',
  type: 'image',
  x: 400,
  y: 100,
  w: 240,
  h: 180,
  ord: 'a2',
  src: 'fenmyrmedia://media/big.png',
};

execFileSync('git', ['init', '-q', '--bare', '-b', 'main', github]);
fs.mkdirSync(repoA);
git(repoA, 'init', '-q', '-b', 'main');
const c = checks();
let A: Launched | null = null,
  B: Launched | null = null;
try {
  A = await computer('A');
  const a = A.page;
  const plan = (cards: unknown[]) =>
    JSON.stringify({ id: 'plan', name: 'Plan', folder: 'ideas', cards, wires: [], tray: [] });
  await a.evaluate(
    async ({ repo, board }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'pa', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'ideas', name: 'Ideas', project: 'pa', open: true }],
        order: { ideas: ['plan'] },
      });
      await window.Fenmyr.save(JSON.parse(board));
      await window.__fenmyr.refreshBoards();
    },
    { repo: repoA, board: plan([note]) },
  );
  git(repoA, 'add', '-A');
  git(repoA, 'commit', '-qm', 'start');
  git(repoA, 'remote', 'add', 'origin', github);
  git(repoA, 'push', '-q', '-u', 'origin', 'main');
  execFileSync('git', ['clone', '-q', github, repoB], { env });
  B = await computer('B');
  const b = B.page;
  await b.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'pb', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [],
      order: {},
    });
    await window.__fenmyr.refreshBoards();
  }, repoB);
  await fetched(b, repoB);
  await until(
    b,
    async () => (await b.evaluate(async () => (await window.Fenmyr.list()).some(x => x.id === 'plan'))) === true,
    'B has the board',
  );
  await b.evaluate(() => window.__fenmyr.openBoard('plan'));
  await quiet(b, { motion: false });

  await c.check(
    'a 30 MB picture on a repo board is committed and pushed: the push goes through without it',
    async () => {
      const big = path.join(A?.data ?? '', 'fenmyr', 'media', 'big.png');
      fs.mkdirSync(path.dirname(big), { recursive: true });
      fs.closeSync(fs.openSync(big, 'w'));
      fs.truncateSync(big, 30 * 1024 * 1024);
      await a.evaluate(
        async board => {
          await window.Fenmyr.save(JSON.parse(board));
          await window.__fenmyr.refreshBoards();
        },
        plan([note, picture]),
      );
      // opened only now, so the page never saves the board as it was before the picture
      await a.evaluate(() => window.__fenmyr.openBoard('plan'));
      await quiet(a, { motion: false });
      await a.evaluate(
        root => window.Fenmyr.gitCommit({ root, scope: { kind: 'project' }, message: 'A big picture' }),
        repoA,
      );
      await a.evaluate(() => window.dispatchEvent(new Event('focus')));
      await until(a, async () => /to push/.test(await bar(a)), 'the bar shows the commit');
      await chatOpen(a);
      await fromGitMenu(a, /Push main to GitHub/);
      await a.locator('#mcList .m-acts button.danger', { hasText: 'Push main to' }).last().click();
      await until(a, async () => git(github, 'rev-parse', 'main') === git(repoA, 'rev-parse', 'HEAD'), 'GitHub has it');
      assert.match(await said(a), /Pushed\./);
      const onGitHub = git(github, 'ls-tree', '-r', '--name-only', 'main').split('\n');
      assert.ok(onGitHub.includes('fenmyr/media/big.png.too-big'), 'GitHub has the note');
      assert.ok(!onGitHub.includes('fenmyr/media/big.png'), 'and not the picture');
      assert.match(git(github, 'show', 'main:fenmyr/boards/plan.json'), /big\.png/, 'and the board names it');
      assert.ok(fs.existsSync(big), 'which stays on A');
    },
  );

  await c.check('the other computer reads the board in, and its picture card says the picture is too big', async () => {
    await fetched(b, repoB);
    const words = b.locator('#cards [data-id="p1"] .img-gone p');
    await words.waitFor({ timeout: 20000 });
    assert.strictEqual(
      await words.textContent(),
      'This picture is too big for the repo, so it is only on the computer it was added on.',
    );
  });
} finally {
  await A?.close();
  await B?.close();
}
c.done();
fs.rmSync(work, { recursive: true, force: true });
