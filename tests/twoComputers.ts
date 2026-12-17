// Two computers on one project (#518): two copies of the app, each with its own data folder, and a bare repo standing for
// GitHub. The second makes a new project and gets it from GitHub in the Repo… dialog, with gh stood in for, and has the
// same folders, boards and prototype, with nothing for git to commit. With the board open on both, a move on one and a
// reword on the other keep both, and the second push is refused until it pulls; two cards added, one on each, both stay;
// a pull or a checkout in a terminal under the open board comes in without writing over it or being undone; words
// changed on both are a clash, and this computer's stand; a card removed on one and changed on the other is a clash.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { ghStandIn } from './support/ghStandIn.ts';
import { type Launched, launch } from './support/launch.ts';
import { fromGitMenu } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-two-')));
// GitHub's folder of bare repos, where the stand-in gh clones from on B
const githubDir = path.join(work, 'github'),
  github = path.join(githubDir, 'ann', 'acme.git'),
  repoA = path.join(work, 'a');
let repoB = '';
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
const computer = (name: string, more: Record<string, string> = {}) =>
  launch({
    env: {
      GIT_AUTHOR_NAME: name,
      GIT_AUTHOR_EMAIL: 'x@e.st',
      GIT_COMMITTER_NAME: name,
      GIT_COMMITTER_EMAIL: 'x@e.st',
      ...more,
    },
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
type Card = { id: string; x: number; body: string };
const cardsOn = (page: Page) =>
  page.evaluate(() =>
    (window.__fenmyr.curBoard()?.cards ?? []).map(c => ({ id: c.id, x: c.x, body: 'body' in c ? (c.body ?? '') : '' })),
  );
const card = async (page: Page, id: string): Promise<Card | undefined> => (await cardsOn(page)).find(c => c.id === id);
const bar = async (page: Page) => (await page.locator('#prGit').textContent()) ?? '';

// what a person does: commit the project, push it from the git menu and say yes
async function commitAndPush(page: Page, root: string) {
  // after a pull, a commit made before it may be all there is; the bar's count says whether one is waiting
  await page.evaluate(
    root => window.Fenmyr.gitCommit({ root, scope: { kind: 'project' }, message: 'Work' }).catch(() => null),
    root,
  );
  // a redraw of the bar closes its menu, so the menu opens once the bar shows the commit
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await until(page, async () => /to push/.test(await bar(page)), 'the bar shows the commit');
  await chatOpen(page);
  await fromGitMenu(page, /Push main to GitHub/);
  await page.locator('#mcList .m-acts button.danger', { hasText: 'Push main to' }).last().click();
}
const pushed = (page: Page, root: string) =>
  until(page, async () => git(github, 'rev-parse', 'main') === git(root, 'rev-parse', 'HEAD'), 'GitHub has it');
// the hourly fetch, and again if it didn't reach GitHub, as the app would within the hour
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
// the git bar is in Myra's chat
async function chatOpen(page: Page) {
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
}
async function pull(page: Page) {
  const before = (await said(page)).split('Pulled.').length;
  await chatOpen(page);
  await until(page, async () => /to pull/.test(await bar(page)), 'the bar says what there is to pull');
  await fromGitMenu(page, /Pull \d+ from GitHub/);
  await until(page, async () => (await said(page)).split('Pulled.').length > before, 'it pulled');
}
// words typed into a note's body, as a person does, replacing what was there
async function reword(page: Page, id: string, words: string) {
  await page.locator(`#cards [data-id="${id}"] .note-body`).dblclick();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(words);
  await page.keyboard.press('Escape');
  await quiet(page, { motion: false });
}

const note = (id: string, x: number, ord: string, body: string) => ({
  id,
  type: 'note',
  x,
  y: 100,
  w: 200,
  h: 120,
  ord,
  title: id,
  body,
});

fs.mkdirSync(path.dirname(github), { recursive: true });
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', github]);
fs.mkdirSync(repoA);
git(repoA, 'init', '-q', '-b', 'main');
const c = checks();
let A: Launched | null = null,
  B: Launched | null = null;
try {
  A = await computer('A');
  const a = A.page;
  await a.evaluate(
    async ({ repo, board }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'pa', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [
          { id: 'ideas', name: 'Ideas', project: 'pa', open: true },
          { id: 'code', name: 'Prototypes', project: 'pa', kind: 'prototyping', open: true },
        ],
        order: { ideas: ['plan'], code: ['flow'] },
      });
      await window.Fenmyr.save(JSON.parse(board));
      const made = await window.Fenmyr.protoCreate({ root: repo, name: 'Sign up', stack: 'html' });
      await window.Fenmyr.save({
        id: 'flow',
        name: 'Sign up',
        kind: 'prototype',
        proto: { dir: made.dir, stack: 'html' },
        folder: 'code',
        cards: [],
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      // asking git what changed writes the copies first
      await window.Fenmyr.gitStatus(repo);
    },
    {
      repo: repoA,
      board: JSON.stringify({
        id: 'plan',
        name: 'Plan',
        folder: 'ideas',
        cards: [note('n1', 100, 'a1', 'one'), note('n2', 400, 'a2', 'two'), note('n3', 700, 'a3', 'three')],
        wires: [],
        tray: [],
      }),
    },
  );
  git(repoA, 'add', '-A');
  git(repoA, 'commit', '-qm', 'start');
  git(repoA, 'remote', 'add', 'origin', github);
  git(repoA, 'push', '-q', '-u', 'origin', 'main');
  B = await computer(
    'B',
    ghStandIn(path.join(work, 'bin'), githubDir, 'ann', [{ owner: 'ann', name: 'acme', private: true }]),
  );
  const b = B.page;
  repoB = path.join(fs.realpathSync(B.data), 'fenmyr-projects', 'acme');

  await c.check(
    'the second computer gets the project from GitHub, with its folders, boards and prototype',
    async () => {
      await b.evaluate(async () => {
        await window.Fenmyr.saveFolders({ projects: [{ id: 'pb', name: 'Acme', open: true }], folders: [], order: {} });
        await window.__fenmyr.refreshBoards();
      });
      await b.evaluate(() => {
        const head = document.querySelector('#boards .node.project .node-head');
        head?.dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }),
        );
        document.querySelector<HTMLElement>('#rowMenu [data-m="repo"]')?.click();
      });
      await b.click('.rl-body [data-a="fromGitHub"]');
      await b.click('.rl-repo:has-text("ann/acme")');
      await b.waitForFunction(() => /Online copy/.test(document.querySelector('.rl-body')?.textContent ?? ''));
      await b.click('.rl-body [data-a="done"]');
      await quiet(b, { motion: false });
      const boards = await b.evaluate(async () =>
        (await window.Fenmyr.list())
          .filter(x => x.id === 'plan' || x.id === 'flow')
          .map(x => [x.id, x.folder, x.kind ?? 'board'])
          .sort(),
      );
      assert.deepStrictEqual(boards, [
        ['flow', 'code', 'prototype'],
        ['plan', 'ideas', 'board'],
      ]);
      const library: { folders: { id: string; name: string; kind?: string }[] } = JSON.parse(
          fs.readFileSync(path.join(B?.data ?? '', 'fenmyr', 'folders.json'), 'utf8'),
        ),
        folders = library.folders.map(f => [f.id, f.name, f.kind ?? '']);
      assert.deepStrictEqual(
        folders.filter(f => f[2] !== 'notSynced').sort(),
        [
          ['code', 'Prototypes', 'prototyping'],
          ['ideas', 'Ideas', ''],
        ],
        'A’s folders, and no second prototyping folder',
      );
      assert.ok(
        fs.existsSync(path.join(repoB, 'prototypes', 'sign-up', 'index.html')),
        'the prototype’s code came too',
      );
      assert.strictEqual(git(repoB, 'status', '--porcelain'), '', 'and git has nothing to commit');
    },
  );

  await a.evaluate(() => window.__fenmyr.openBoard('plan'));
  await b.evaluate(() => window.__fenmyr.openBoard('plan'));
  await quiet(a, { motion: false });
  await quiet(b, { motion: false });

  await c.check('with the board open on both, a move here and a reword there keep both', async () => {
    const at = await a.locator('#cards [data-id="n1"]').boundingBox();
    if (!at) throw new Error('n1 isn’t drawn');
    await a.mouse.move(at.x + at.width / 2, at.y + 12);
    await a.mouse.down();
    await a.mouse.move(at.x + at.width / 2 + 150, at.y + 12, { steps: 8 });
    await a.mouse.up();
    await quiet(a, { motion: false });
    const moved = (await card(a, 'n1'))?.x ?? 0;
    assert.ok(moved > 100, 'A moved n1');
    await reword(b, 'n2', 'two, from B');
    await commitAndPush(a, repoA);
    await pushed(a, repoA);
    await commitAndPush(b, repoB);
    await until(b, async () => /Pull first, then push again/.test(await said(b)), 'B’s push is refused');
    await pull(b);
    assert.deepStrictEqual(
      [(await card(b, 'n1'))?.x, (await card(b, 'n2'))?.body],
      [moved, 'two, from B'],
      'B has the move and its words',
    );
    await commitAndPush(b, repoB);
    await pushed(b, repoB);
    await fetched(a, repoA);
    await until(a, async () => (await card(a, 'n2'))?.body === 'two, from B', 'A reads B’s words in');
    assert.strictEqual((await card(a, 'n1'))?.x, moved, 'and A’s move stays');
    await pull(a);
  });

  await c.check('a card added on each computer: both stay', async () => {
    const added = async (page: Page, x: number, words: string) => {
      const id = await page.evaluate(x => window.__fenmyr.newNote(x, 400), x);
      await page.keyboard.type(words);
      await page.keyboard.press('Escape');
      await quiet(page, { motion: false });
      return id;
    };
    const fromA = await added(a, 100, 'new on A'),
      fromB = await added(b, 500, 'new on B');
    await commitAndPush(a, repoA);
    await pushed(a, repoA);
    await commitAndPush(b, repoB);
    await until(b, async () => /Pull first, then push again/.test(await said(b)), 'B’s push is refused');
    await pull(b);
    await commitAndPush(b, repoB);
    await pushed(b, repoB);
    await fetched(a, repoA);
    await until(a, async () => (await cardsOn(a)).some(x => x.id === fromB), 'A reads B’s card in');
    await pull(a);
    const ids = async (page: Page) => (await cardsOn(page)).map(x => x.id).sort();
    assert.deepStrictEqual(await ids(a), await ids(b), 'both have the same cards');
    assert.ok((await ids(a)).includes(fromA) && (await ids(a)).includes(fromB), 'with both new ones');
  });

  // What B's board holds on disk, read as git sees it.
  const bOnDisk = () => {
    const b = JSON.parse(fs.readFileSync(path.join(repoB, 'fenmyr/boards/plan.json'), 'utf8'));
    return Object.fromEntries(b.cards.map((x: Card) => [x.id, { x: x.x, body: x.body }]));
  };
  await c.check(
    'a pull in a terminal under B’s open board, with B’s move not yet written: B keeps both, and Undo keeps A’s',
    async () => {
      await reword(a, 'n1', 'one, from A');
      await commitAndPush(a, repoA);
      await pushed(a, repoA);
      assert.strictEqual(git(repoB, 'status', '--porcelain'), '', 'B has nothing uncommitted');
      // B's writes wait, as a write still to come does
      await b.evaluate(() => {
        const real = window.Fenmyr.save;
        let open = () => {};
        const gate = new Promise<void>(done => {
          open = done;
        });
        Reflect.set(window, '__openGate', () => {
          window.Fenmyr.save = real;
          open();
        });
        window.Fenmyr.save = async board => {
          await gate;
          return real(board);
        };
      });
      const at = await b.locator('#cards [data-id="n2"]').boundingBox();
      if (!at) throw new Error('n2 isn’t drawn');
      await b.mouse.move(at.x + at.width / 2, at.y + 12);
      await b.mouse.down();
      await b.mouse.move(at.x + at.width / 2, at.y + 212, { steps: 8 });
      await b.mouse.up();
      await b.waitForFunction(() => (window.__fenmyr.curBoard()?.cards.find(x => x.id === 'n2')?.y ?? 0) > 200);
      git(repoB, 'pull', '-q', '--ff-only');
      await b.evaluate(() => Reflect.get(window, '__openGate')());
      const both = async () => {
        const n1 = await card(b, 'n1'),
          y = await b.evaluate(() => window.__fenmyr.curBoard()?.cards.find(x => x.id === 'n2')?.y ?? 0);
        return n1?.body === 'one, from A' && y > 200;
      };
      await until(b, both, 'B has A’s words and its own move');
      await until(
        b,
        async () => {
          const disk = JSON.parse(fs.readFileSync(path.join(repoB, 'fenmyr/boards/plan.json'), 'utf8'));
          const n1 = disk.cards.find((x: Card) => x.id === 'n1'),
            n2 = disk.cards.find((x: { id: string; y: number }) => x.id === 'n2');
          return n1?.body === 'one, from A' && n2?.y > 200;
        },
        'the next save keeps both',
      );
      await b.keyboard.press('Control+z');
      await quiet(b, { motion: false });
      assert.strictEqual((await card(b, 'n1'))?.body, 'one, from A', 'Undo takes back B’s move, never A’s words');
      assert.ok(
        (await b.evaluate(() => window.__fenmyr.curBoard()?.cards.find(x => x.id === 'n2')?.y ?? 0)) < 200,
        'B’s move is undone',
      );
      assert.strictEqual(bOnDisk().n1?.body, 'one, from A', 'and A’s words stay on disk');
      assert.strictEqual(git(repoB, 'status', '--porcelain'), '', 'B’s board is as GitHub has it again');
    },
  );

  await c.check('a checkout of an older commit in a terminal shows that version on B’s open board', async () => {
    git(repoB, 'checkout', '-q', 'HEAD~1');
    await until(b, async () => (await card(b, 'n1'))?.body === 'one', 'B shows the older words');
    await quiet(b, { motion: false });
    assert.strictEqual(git(repoB, 'status', '--porcelain'), '', 'nothing is written over the checkout');
    git(repoB, 'checkout', '-q', 'main');
    await until(b, async () => (await card(b, 'n1'))?.body === 'one, from A', 'and the newer ones on going back');
    await quiet(b, { motion: false });
    assert.strictEqual(git(repoB, 'status', '--porcelain'), '');
  });

  await c.check(
    'words changed on both are a clash: each computer’s own stand, and the bar asks for a look',
    async () => {
      await reword(a, 'n3', 'three, from A');
      await reword(b, 'n3', 'three, from B');
      await commitAndPush(a, repoA);
      await pushed(a, repoA);
      await fetched(b, repoB);
      await until(b, async () => /clashed with yours/.test(await said(b)), 'B is told');
      assert.strictEqual((await card(b, 'n3'))?.body, 'three, from B', 'B’s words stand');
      assert.ok(await b.locator('#clashBar').isVisible(), 'the bar shows');
      // B keeps its own: the clash is settled, and B's words go to GitHub after a pull
      await b.click('#cbReview');
      await b.click('#crKeep');
      await quiet(b, { motion: false });
      assert.ok(!(await b.locator('#clashBar').isVisible()), 'kept, the bar goes');
      await pull(b);
      await commitAndPush(b, repoB);
      await pushed(b, repoB);
      await fetched(a, repoA);
      await until(a, async () => (await card(a, 'n3'))?.body === 'three, from B', 'A takes the words B chose');
      await pull(a);
    },
  );

  await c.check('a card removed on one computer and changed on the other is a clash', async () => {
    await a.locator('#cards [data-id="n3"]').click({ position: { x: 20, y: 12 } });
    await a.keyboard.press('Delete');
    await quiet(a, { motion: false });
    assert.strictEqual(await card(a, 'n3'), undefined, 'A removed n3');
    await reword(b, 'n3', 'three, kept by B');
    await commitAndPush(a, repoA);
    await pushed(a, repoA);
    await fetched(b, repoB);
    await until(b, async () => /clashed with yours/.test(await said(b)), 'B is told');
    assert.strictEqual((await card(b, 'n3'))?.body, 'three, kept by B', 'B keeps the card while it decides');
    const kinds = await b.evaluate(() => window.__fenmyr.curBoard()?.clashes?.map(x => x.kind));
    assert.deepStrictEqual(kinds, ['droppedThere']);
  });
} finally {
  await A?.close();
  await B?.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
