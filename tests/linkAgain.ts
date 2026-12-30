// Linking a project to its repo again merges as a pull does (#1373), in the app. Each project is linked to its own repo
// on the stand-in GitHub, commits and pushes, and is unlinked; a second clone, as the other computer, and this computer
// go on changing its boards, and Repo… gets it from GitHub again. What each side changed is kept, a folder new on GitHub
// comes in, a board deleted here comes back, and nothing in the copy takes GitHub's version back. Words both changed are
// a clash that Push asks about first, with no record of the last read a changed board is one clash for the whole of it,
// and with nothing new on GitHub nothing is said or asked.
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
import { fromGitMenu } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-again-')));
const bin = path.join(work, 'bin'),
  github = path.join(work, 'github');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], { env }).toString();

// a project for each story, so none leans on what another left
const ACME = { id: 'p1', name: 'Acme', repo: 'acme' },
  BAKERY = { id: 'p2', name: 'Bakery', repo: 'bakery' },
  CELLAR = { id: 'p3', name: 'Cellar', repo: 'cellar' },
  DAIRY = { id: 'p4', name: 'Dairy', repo: 'dairy' },
  // its repo has no commit until the app makes one, as one Fenmyr made for the project
  ESTATE = { id: 'p5', name: 'Estate', repo: 'estate' },
  PROJECTS = [ACME, BAKERY, CELLAR, DAIRY, ESTATE];
type Project = typeof ACME;
// each with a commit of its own, so no two repos share one
for (const p of PROJECTS) githubRepo(github, 'ann', p.repo, p === ESTATE ? {} : { 'README.md': `${p.name}\n` });

const l = await launch({
  env: {
    ...ghStandIn(
      bin,
      github,
      'ann',
      PROJECTS.map(p => ({ owner: 'ann', name: p.repo, private: true })),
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

const note = (id: string, x: number, body: string) => ({
  id,
  type: 'note',
  x,
  y: 100,
  w: 200,
  h: 120,
  ord: `a${x}`,
  title: id,
  body,
});
type Note = ReturnType<typeof note>;
type Made = { id: string; name: string; folder: string; cards: Note[] };

const save = (board: Made) =>
  page.evaluate(
    async json => {
      await window.Fenmyr.save(JSON.parse(json));
      await window.__fenmyr.refreshBoards();
    },
    JSON.stringify({ ...board, v: BOARD_FORMAT, wires: [], tray: [] }),
  );
const load = (id: string) =>
  page.evaluate(async id => {
    const b = await window.Fenmyr.load(id);
    return b
      ? {
          name: b.name,
          bodies: Object.fromEntries((b.cards ?? []).map(card => [card.id, 'body' in card ? card.body : undefined])),
          clashes: (b.clashes ?? []).map(x => [x.kind, x.at.join('.')]),
        }
      : null;
  }, id);
const reword = (id: string, card: string, body: string) =>
  page.evaluate(
    async ({ id, card, body }) => {
      const b = await window.Fenmyr.load(id),
        found = b?.cards?.find(x => x.id === card);
      if (!b || !found || !('body' in found)) throw new Error(`${id} has no note ${card}`);
      found.body = body;
      await window.Fenmyr.save(b);
      await window.__fenmyr.refreshBoards();
    },
    { id, card, body },
  );

const repoOf = (p: Project) => {
  const at = r.project(p.name)?.repo?.path;
  assert.ok(at, `${p.name} is linked`);
  return at;
};
const commitAndPush = async (p: Project) => {
  const root = repoOf(p);
  await page.evaluate(async root => {
    await window.Fenmyr.gitStatus(root);
    await window.Fenmyr.gitCommit({ root, scope: { kind: 'project' }, message: 'Boards' });
    await window.Fenmyr.gitPush({ root, account: 'ann' });
  }, root);
  const bare = path.join(github, 'ann', `${p.repo}.git`);
  assert.strictEqual(git(bare, 'rev-parse', 'main'), git(root, 'rev-parse', 'HEAD'), `${p.name} is pushed`);
};
const repoMenu = async (p: Project) => {
  await page.click(`#boards .node.project:has(.node-head:has-text("${p.name}")) .node-head`, { button: 'right' });
  await page.click('#rowMenu [data-m="repo"]');
};
const getIt = async (p: Project) => {
  await page.click('.rl-body [data-a="fromGitHub"]');
  await r.sees(new RegExp(`ann\\/${p.repo}`));
  await r.choose(`ann/${p.repo}`);
  await r.sees(/Online copy/);
};
const done = async () => {
  await r.press('done');
  await r.closed();
};
// linked to its empty repo on GitHub, as a person does it
const link = async (p: Project) => {
  await repoMenu(p);
  await getIt(p);
  await done();
};
const unlink = async (p: Project) => {
  await repoMenu(p);
  await r.sees(/Online copy/);
  await r.press('unlink');
  await page.click('.rl-body [data-a="unlinkYes"]');
  await r.closed();
  assert.strictEqual(r.project(p.name)?.repo, undefined, `${p.name} is unlinked`);
};
/** Gets the repo again and gives what the Linked screen and Myra said of it. */
const linkAgain = async (p: Project) => {
  const before = (await r.said()).length;
  await repoMenu(p);
  await getIt(p);
  await quiet(page, { motion: false });
  const screen = await r.screen();
  await done();
  return { screen, myra: (await r.said()).slice(before), copy: repoOf(p) };
};

type Copy = Record<string, unknown> & { name: string; cards: Note[] };
const boardFile = (id: string) => `fenmyr/boards/${id}.json`;
type Folders = { folders: unknown[]; order: Record<string, string[]> };
const asCopy = (text: string): Copy => JSON.parse(text);
const asFolders = (text: string): Folders => JSON.parse(text);
// the other computer: a clone of its own, which changes the project's copies and pushes them
const elsewhere = (p: Project, change: (read: (rel: string) => string) => Record<string, unknown>) => {
  const dir = path.join(work, `other-${p.repo}`);
  execFileSync('git', ['clone', '-q', path.join(github, 'ann', `${p.repo}.git`), dir], { env });
  const files = change(rel => fs.readFileSync(path.join(dir, rel), 'utf8'));
  for (const [rel, value] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), `${JSON.stringify(value, null, 2)}\n`);
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'From the other computer');
  git(dir, 'push', '-q');
};
const rewordThere = (p: Project, id: string, card: string, body: string) =>
  elsewhere(p, read => {
    const board = asCopy(read(boardFile(id)));
    return { [boardFile(id)]: { ...board, cards: board.cards.map(x => (x.id === card ? { ...x, body } : x)) } };
  });

try {
  await page.evaluate(async projects => {
    await window.Fenmyr.saveFolders({
      projects: projects.map(({ id, name }) => ({ id, name, open: true })),
      folders: [
        { id: 'ideas', name: 'Ideas', project: 'p1', open: true },
        { id: 'later', name: 'Later', project: 'p1', open: true },
        { id: 'bread', name: 'Bread', project: 'p2', open: true },
        { id: 'wine', name: 'Wine', project: 'p3', open: true },
        { id: 'milk', name: 'Milk', project: 'p4', open: true },
        { id: 'fields', name: 'Fields', project: 'p5', open: true },
      ],
      order: { ideas: ['plan', 'gone'], later: ['todo'] },
    });
  }, PROJECTS);
  await save({ id: 'plan', name: 'Plan', folder: 'ideas', cards: [note('n1', 100, 'one'), note('n2', 400, 'two')] });
  await save({ id: 'gone', name: 'Gone', folder: 'ideas', cards: [] });
  await save({ id: 'todo', name: 'To do', folder: 'later', cards: [] });
  await save({ id: 'loaf', name: 'Loaf', folder: 'bread', cards: [note('b1', 100, 'flour')] });
  await save({ id: 'cask', name: 'Cask', folder: 'wine', cards: [note('c1', 100, 'oak'), note('c2', 400, 'cork')] });
  await save({ id: 'churn', name: 'Churn', folder: 'milk', cards: [note('d1', 100, 'cream')] });
  await save({ id: 'barn', name: 'Barn', folder: 'fields', cards: [note('e1', 100, 'hay')] });

  let got: Awaited<ReturnType<typeof linkAgain>> | undefined;
  const after = () => {
    assert.ok(got, 'the project was linked again');
    return got;
  };
  await c.check('a project that both computers changed is got from GitHub again', async () => {
    await link(ACME);
    await commitAndPush(ACME);
    await unlink(ACME);
    elsewhere(ACME, read => {
      const plan = asCopy(read(boardFile('plan'))),
        file = asFolders(read('fenmyr/project.json'));
      return {
        [boardFile('plan')]: {
          ...plan,
          name: 'Plan, renamed',
          cards: plan.cards.map(x => (x.id === 'n1' ? { ...x, body: 'one, there' } : x)),
        },
        [boardFile('bake')]: { ...plan, id: 'bake', name: 'Bake', folder: 'extra', cards: [] },
        'fenmyr/project.json': {
          ...file,
          folders: [...file.folders, { id: 'extra', name: 'Extra', open: true, parent: null }],
          order: { ...file.order, extra: ['bake'] },
        },
      };
    });
    await reword('plan', 'n2', 'two, here');
    await page.evaluate(async () => {
      await window.Fenmyr.remove('gone');
      await window.__fenmyr.refreshBoards();
    });
    got = await linkAgain(ACME);
  });

  await c.check('Plan has the other computer’s name and words, and this computer’s', async () => {
    after();
    assert.deepStrictEqual(await load('plan'), {
      name: 'Plan, renamed',
      bodies: { n1: 'one, there', n2: 'two, here' },
      clashes: [],
    });
  });

  await c.check('the new folder is in the project with its board, and the deleted board is back', async () => {
    after();
    assert.strictEqual(r.library().folders.find(f => f.id === 'extra')?.project, 'p1');
    const boards = await r.boards();
    assert.strictEqual(boards.find(b => b.id === 'bake')?.folder, 'extra');
    assert.strictEqual(boards.find(b => b.id === 'gone')?.folder, 'ideas');
  });

  await c.check('the copy differs from GitHub only by this computer’s change, with no board deleted', async () => {
    const { copy } = after(),
      there = asCopy(git(copy, 'show', `HEAD:${boardFile('plan')}`)),
      here = asCopy(fs.readFileSync(path.join(copy, boardFile('plan')), 'utf8'));
    assert.strictEqual(there.name, 'Plan, renamed', 'HEAD is what GitHub has');
    assert.deepStrictEqual(here, {
      ...there,
      cards: there.cards.map(x => (x.id === 'n2' ? { ...x, body: 'two, here' } : x)),
    });
    assert.notStrictEqual(git(copy, 'diff', 'HEAD', '--', boardFile('plan')), '', 'this computer’s change waits');
    assert.doesNotMatch(git(copy, 'status', '--porcelain', '--', 'fenmyr/boards'), /^( D|D )/m);
  });

  await c.check('the Linked screen and Myra say what came in', async () => {
    const { screen, myra } = after();
    assert.match(screen, /1 board took in changes from GitHub\./);
    assert.doesNotMatch(screen, /clashed/);
    assert.match(myra, /I brought in what the other computer changed on 1 board ✦/);
  });

  await c.check('with no record of the last read, a board both changed is one clash and keeps its words', async () => {
    await link(CELLAR);
    await commitAndPush(CELLAR);
    await unlink(CELLAR);
    const record = path.join(l.data, 'fenmyr', 'repo-read.json');
    assert.ok(fs.existsSync(record), 'there was a record to lose');
    fs.rmSync(record);
    rewordThere(CELLAR, 'cask', 'c1', 'steel');
    await reword('cask', 'c2', 'wax');
    const { screen } = await linkAgain(CELLAR);
    assert.match(screen, /1 change clashed with yours/);
    assert.deepStrictEqual(await load('cask'), {
      name: 'Cask',
      bodies: { c1: 'oak', c2: 'wax' },
      clashes: [['unrelated', '']],
    });
  });

  await c.check('with nothing new on GitHub, an edit made while unlinked is no clash and nothing came in', async () => {
    await link(DAIRY);
    await commitAndPush(DAIRY);
    // changed again after the first push, so only the record of the second says what GitHub had
    await reword('churn', 'd1', 'butter');
    await commitAndPush(DAIRY);
    await unlink(DAIRY);
    await reword('churn', 'd1', 'cheese');
    const { screen, myra } = await linkAgain(DAIRY);
    assert.doesNotMatch(screen, /took in changes|clashed/);
    assert.doesNotMatch(myra, /brought in|clashed/);
    assert.deepStrictEqual(await load('churn'), { name: 'Churn', bodies: { d1: 'cheese' }, clashes: [] });
  });

  await c.check('nor is one in a repo that held nothing until this computer’s first push', async () => {
    await link(ESTATE);
    await commitAndPush(ESTATE);
    await unlink(ESTATE);
    await reword('barn', 'e1', 'straw');
    const { screen } = await linkAgain(ESTATE);
    assert.doesNotMatch(screen, /took in changes|clashed/);
    assert.deepStrictEqual(await load('barn'), { name: 'Barn', bodies: { e1: 'straw' }, clashes: [] });
  });

  // last, since it leaves a board open
  await c.check('words both changed are a clash, this computer’s stand, and Push asks for a look', async () => {
    await link(BAKERY);
    await commitAndPush(BAKERY);
    await unlink(BAKERY);
    rewordThere(BAKERY, 'loaf', 'b1', 'rye');
    await reword('loaf', 'b1', 'spelt');
    const { screen } = await linkAgain(BAKERY);
    assert.match(screen, /1 change clashed with yours, and yours was kept\. Look at it before you push\./);
    assert.deepStrictEqual(await load('loaf'), {
      name: 'Loaf',
      bodies: { b1: 'spelt' },
      clashes: [['field', 'card.b1.body']],
    });
    await page.evaluate(async root => {
      await window.__fenmyr.openBoard('loaf');
      await window.Fenmyr.gitCommit({ root, scope: { kind: 'project' }, message: 'Spelt' });
      window.dispatchEvent(new Event('focus'));
    }, repoOf(BAKERY));
    if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
      await page.click('#mPill');
    const before = (await r.said()).length;
    await fromGitMenu(page, /Push main to GitHub/);
    await quiet(page, { motion: false });
    const asked = (await r.said()).slice(before);
    assert.match(asked, /Look at 1 board before pushing/);
    assert.doesNotMatch(asked, /Push main of /);
  });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
