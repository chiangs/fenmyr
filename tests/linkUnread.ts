// Linking a project again when what is on GitHub isn't what was last fetched, or can't be read (#1373), in the app. An
// older folder is fetched before it is read, so words put back here after another computer's change stand. While the
// first read fails, the Linked screen says so and nothing is committed or pushed until it works. A board taken out on
// GitHub is said to be kept here.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { ghStandIn, githubRepo } from './support/ghStandIn.ts';
import { repoDialog } from './support/githubProjects.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-unread-')));
const bin = path.join(work, 'bin'),
  github = path.join(work, 'github');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], { env, stdio: 'pipe' })
    .toString()
    .trim();
const NAMES = ['attic', 'brook', 'creek'] as const;
type Name = (typeof NAMES)[number];
for (const n of NAMES) githubRepo(github, 'ann', n, { 'README.md': `${n}\n` });
const bare = (n: Name) => path.join(github, 'ann', `${n}.git`);

const l = await launch({
  env: {
    ...ghStandIn(
      bin,
      github,
      'ann',
      NAMES.map(name => ({ owner: 'ann', name, private: true })),
    ),
    GIT_CONFIG_NOSYSTEM: '1',
  },
});
const { page } = l;
const r = repoDialog(l);
const c = checks({
  progress: true,
  after: () => page.evaluate(() => document.querySelector('.tdlg-wrap')?.remove()),
});

const note = (id: string, body: string) => ({ id, type: 'note', x: 0, y: 0, w: 200, h: 120, ord: 'a1', body });
const save = (id: string, folder: string, body: string) =>
  page.evaluate(
    async json => {
      await window.Fenmyr.save(JSON.parse(json));
      await window.__fenmyr.refreshBoards();
    },
    JSON.stringify({ id, name: id, folder, v: BOARD_FORMAT, cards: [note('n', body)], wires: [], tray: [] }),
  );
const words = (id: string) =>
  page.evaluate(async id => {
    const b = await window.Fenmyr.load(id),
      n = b?.cards?.[0];
    return { body: n && 'body' in n ? n.body : undefined, clashes: b?.clashes?.length ?? 0 };
  }, id);
const onGitHub = (n: Name) => JSON.parse(git(bare(n), 'show', `main:fenmyr/boards/${n}-plan.json`)).cards[0].body;

const openRepo = async (n: Name) => {
  await page.click(`#boards .node.project:has(.fname:text-is("${n}")) .node-head`, { button: 'right' });
  await page.click('#rowMenu [data-m="repo"]');
  await r.sees(/Made it on another computer|Online copy/);
};
// links and gives what the Linked screen says; from: a folder here, or a new copy from GitHub
const link = async (n: Name, from?: string) => {
  await openRepo(n);
  if (from) {
    await page.evaluate(dir => Reflect.set(window.Fenmyr, 'repoPick', async () => dir), from);
    await page.click('.rl-body [data-a="pick"]');
  } else {
    await page.click('.rl-body [data-a="fromGitHub"]');
    await page.waitForSelector('.rl-repo');
    await r.choose(`ann/${n}`);
  }
  await r.sees(/Online copy/);
  await quiet(page, { motion: false });
  const screen = await r.screen();
  await r.press('done');
  await r.closed();
  const root = r.project(n)?.repo?.path;
  assert.ok(root, `${n} is linked`);
  return { screen, root };
};
const unlink = async (n: Name) => {
  await openRepo(n);
  await r.press('unlink');
  await page.click('.rl-body [data-a="unlinkYes"]');
  await r.closed();
};
const commit = (root: string) =>
  page.evaluate(
    root =>
      window.Fenmyr.gitCommit({ root, scope: { kind: 'project' }, message: 'Boards' }).then(
        () => 'done',
        e => String(e),
      ),
    root,
  );
const push = (root: string) =>
  page.evaluate(
    root =>
      window.Fenmyr.gitPush({ root, account: 'ann' }).then(
        () => 'done',
        e => String(e),
      ),
    root,
  );
const linkedAndPushed = async (n: Name) => {
  const { root } = await link(n);
  assert.deepStrictEqual([await commit(root), await push(root)], ['done', 'done']);
  return root;
};
const elsewhere = (n: Name, change: (dir: string) => void) => {
  const dir = path.join(work, `there-${n}`);
  execFileSync('git', ['clone', '-q', bare(n), dir], { env });
  change(dir);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'there');
  git(dir, 'push', '-q');
};
const rewordThere = (n: Name, body: string) =>
  elsewhere(n, dir => {
    const file = path.join(dir, `fenmyr/boards/${n}-plan.json`),
      board = JSON.parse(fs.readFileSync(file, 'utf8'));
    board.cards[0].body = body;
    fs.writeFileSync(file, `${JSON.stringify(board, null, 2)}\n`);
  });

// coming into the project fetches and reads in
const visit = async (n: Name) => {
  for (const go of [`project:${n}`, 'all']) {
    await page.evaluate(go => window.__fenmyr.openHome(go), go);
    await quiet(page, { motion: false });
  }
};

const UNREAD = /haven’t been read in since this project was linked/;

try {
  await page.evaluate(
    names =>
      window.Fenmyr.saveFolders({
        projects: names.map(id => ({ id, name: id, open: true })),
        folders: names.map(n => ({ id: `${n}-f`, name: 'Ideas', project: n, open: true })),
        order: {},
      }),
    [...NAMES],
  );
  for (const n of NAMES) await save(`${n}-plan`, `${n}-f`, 'draft');

  await c.check(
    'an older folder is fetched first, so words put back after the other computer’s change stand',
    async () => {
      const older = await linkedAndPushed('attic');
      await unlink('attic');
      rewordThere('attic', 'final');
      const newer = await link('attic');
      assert.notStrictEqual(newer.root, older);
      assert.strictEqual((await words('attic-plan')).body, 'final', 'the other computer’s words came in');
      await unlink('attic');
      await save('attic-plan', 'attic-f', 'draft');
      await link('attic', older);
      await visit('attic');
      assert.deepStrictEqual(await words('attic-plan'), { body: 'draft', clashes: 0 });
    },
  );

  await c.check('while the first read fails, the screen says so and nothing is committed or pushed', async () => {
    await linkedAndPushed('brook');
    await unlink('brook');
    rewordThere('brook', 'final');
    await page.evaluate(() => {
      const real = window.Fenmyr.repoIncoming;
      Reflect.set(window, '__readAgain', () => Reflect.set(window.Fenmyr, 'repoIncoming', real));
      Reflect.set(window.Fenmyr, 'repoIncoming', async () => {
        throw new Error('Git couldn’t read this project’s repo.');
      });
    });
    const { screen, root } = await link('brook');
    assert.match(screen, /What GitHub has of this project couldn’t be read in yet\./);
    assert.match(await commit(root), UNREAD);
    assert.match(await push(root), UNREAD);
    assert.strictEqual(onGitHub('brook'), 'final');
    await page.evaluate(() => Reflect.get(window, '__readAgain')());
    await visit('brook');
    assert.strictEqual((await words('brook-plan')).body, 'final', 'read in once it could be');
    await save('brook-plan', 'brook-f', 'final, and more');
    assert.deepStrictEqual([await commit(root), await push(root)], ['done', 'done']);
    assert.strictEqual(onGitHub('brook'), 'final, and more');
  });

  await c.check('a board taken out on GitHub is kept here, and the Linked screen says so', async () => {
    await linkedAndPushed('creek');
    await unlink('creek');
    elsewhere('creek', dir => fs.rmSync(path.join(dir, 'fenmyr/boards/creek-plan.json')));
    const { screen } = await link('creek');
    assert.match(screen, /1 board taken out on GitHub is kept here until you choose\./);
    assert.doesNotMatch(screen, /clashed/);
    assert.strictEqual((await words('creek-plan')).body, 'draft');
  });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
