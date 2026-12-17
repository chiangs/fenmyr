// Reading in another computer's boards (#518), in the app. The other computer, a clone that writes copies as Fenmyr
// does, rewords a card, adds a board with a picture in a new folder and a prototyping folder of its own, and pushes:
// coming into the project reads them in, and this computer's prototype board moves into the one both keep.
// Then this computer moves a card while the other rewords again and pushes: Pull reads in first, the open board keeps
// the move and takes the words, and Undo takes back only the move. What comes in while someone types waits for them,
// a push refused because GitHub moved fetches, so the other computer's boards come in and Pull is offered, and words both
// computers changed are a clash: this computer's stand, and Push asks for a look first. A board the other computer
// moved into its Not synced folder goes into this computer's, with no question.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardCopy, copyText } from '../src/shared/boardCopy.ts';
import { launch } from './support/launch.ts';
import { fromGitMenu } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-readin-')));
const repo = path.join(work, 'acme'),
  github = path.join(work, 'github.git'),
  other = path.join(work, 'other');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args], { env })
    .toString()
    .trim();

type Item = Record<string, unknown>;
const note = (id: string, x: number, ord: string, text: string) => ({
  id,
  type: 'note',
  x,
  y: 100,
  w: 200,
  h: 120,
  ord,
  text,
});
const mine: Item = {
  id: 'mine',
  v: 12,
  name: 'Mine',
  folder: 'ideas',
  cards: [note('n1', 100, 'a1', 'one'), note('n2', 400, 'a2', 'two')],
  wires: [],
  tray: [],
};
const picture = 'f00dfeed.png';
const theirs: Item = {
  id: 'theirs',
  v: 12,
  name: 'Theirs',
  folder: 'later',
  cards: [{ id: 'p1', type: 'image', x: 0, y: 0, w: 100, h: 100, ord: 'a1', src: `fenmyrmedia://media/${picture}` }],
  wires: [],
  tray: [],
};
// the other computer writes copies as Fenmyr does, or takes them away (null), and pushes them
const otherPushes = (files: Record<string, string | null>, message: string) => {
  git(other, 'pull', '-q', '--rebase');
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(other, rel)), { recursive: true });
    if (text === null) fs.rmSync(path.join(other, rel));
    else fs.writeFileSync(path.join(other, rel), text);
  }
  git(other, 'add', '-A');
  git(other, 'commit', '-qm', message);
  git(other, 'push', '-q');
};
const copy = (b: Item) => copyText(boardCopy(b));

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
const l = await launch({
  // who commits, since this computer commits before its push is refused
  env: { GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@e.st', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@e.st' },
  prepare: async context => {
    await context.addInitScript(HOURLY);
  },
});
const { page } = l;
const myra = () =>
  page.evaluate(() =>
    window.__fenmyr
      .said()
      .map(m => m.text)
      .join(' | '),
  );
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (await check()) return;
    await quiet(page, { motion: false });
  }
  assert.fail(`${what}: ${await myra()}`);
};
const open = () =>
  page.evaluate(() => {
    const cards = window.__fenmyr.curBoard()?.cards ?? [],
      of = (id: string) => cards.find(c => c.id === id);
    const n2 = of('n2');
    return { x: of('n1')?.x, text: n2 && 'text' in n2 ? n2.text : undefined };
  });

try {
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  await page.evaluate(
    async ({ repo, board }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [
          { id: 'ideas', name: 'Ideas', project: 'p1', open: true },
          { id: 'pz', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true },
        ],
        order: { ideas: ['mine'], pz: ['pb'] },
      });
      await window.Fenmyr.save(JSON.parse(board));
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Checkout',
        kind: 'prototype',
        proto: { dir: 'checkout', stack: 'html' },
        folder: 'pz',
        cards: [],
        wires: [],
        tray: [],
      });
      await window.Fenmyr.save({ id: 'loose', name: 'Loose', cards: [], wires: [], tray: [] });
      await window.__fenmyr.refreshBoards();
      // asking git what changed writes the copies first
      await window.Fenmyr.gitStatus(repo);
    },
    { repo, board: JSON.stringify(mine) },
  );
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'start');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', github]);
  git(repo, 'remote', 'add', 'origin', github);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  execFileSync('git', ['clone', '-q', github, other], { env });

  const file = JSON.parse(fs.readFileSync(path.join(other, 'fenmyr/project.json'), 'utf8'));
  otherPushes(
    {
      'fenmyr/boards/mine.json': copy({
        ...mine,
        cards: [note('n1', 100, 'a1', 'one'), note('n2', 400, 'a2', 'two, there')],
      }),
      'fenmyr/boards/theirs.json': copy(theirs),
      [`fenmyr/media/${picture}`]: 'a picture',
      'fenmyr/project.json': JSON.stringify({
        ...file,
        // and the prototyping folder the other computer made when it linked the repo
        folders: [
          ...file.folders,
          { id: 'later', name: 'Later', parent: null },
          { id: 'pa', name: 'Prototypes', parent: null, kind: 'prototyping' },
        ],
        order: { ...file.order, later: ['theirs'] },
      }),
    },
    'Their changes',
  );

  await page.evaluate(() => window.__fenmyr.openBoard('mine'));
  await until(
    async () => /I brought in what the other computer changed on 2 boards ✦/.test(await myra()),
    'coming into the project reads in',
  );
  assert.deepStrictEqual(await open(), { x: 100, text: 'two, there' }, 'the open board took the words');
  const library = await page.evaluate(async () => {
    const lib = await window.Fenmyr.folders(),
      folders = lib && typeof lib === 'object' && 'folders' in lib && Array.isArray(lib.folders) ? lib.folders : [];
    return {
      boards: (await window.Fenmyr.list()).map(b => [b.id, b.folder]),
      later: folders.find(f => f && typeof f === 'object' && 'id' in f && f.id === 'later'),
      folders: folders.map(f => (f && typeof f === 'object' && 'id' in f ? f.id : null)),
    };
  });
  assert.ok(
    library.boards.some(([id, f]) => id === 'theirs' && f === 'later'),
    'the new board is in its folder',
  );
  assert.ok(library.later, 'the new folder is here');
  assert.ok(
    library.boards.some(([id, f]) => id === 'pb' && f === 'pa'),
    'one prototyping folder: the board moved in',
  );
  assert.ok(!library.folders.includes('pz'), 'and the other prototyping folder went');
  assert.strictEqual(fs.readFileSync(path.join(repo, 'fenmyr/media', picture), 'utf8'), 'a picture');
  assert.ok(!fs.existsSync(path.join(l.data, 'fenmyr/media', picture)), 'once, in the repo its board lives in');
  assert.deepStrictEqual(
    await page.evaluate(repo => window.Fenmyr.repoIncoming({ root: repo }), repo),
    { kind: 'none' },
    'and this computer has read up to there',
  );

  // this computer moves a card on the open board while the other rewords one and renames a board; Pull reads in first
  const at = await page.locator('#cards [data-id="n1"]').boundingBox();
  if (!at) throw new Error('n1 isn’t drawn');
  await page.mouse.move(at.x + at.width / 2, at.y + 12);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 150, at.y + 12, { steps: 8 });
  await page.mouse.up();
  await quiet(page, { motion: false });
  const moved = (await open()).x;
  assert.ok(moved !== undefined && moved > 100, 'this computer moved n1');
  otherPushes(
    {
      'fenmyr/boards/mine.json': copy({
        ...mine,
        cards: [note('n1', 100, 'a1', 'one'), note('n2', 400, 'a2', 'two, again')],
      }),
      'fenmyr/boards/theirs.json': copy({ ...theirs, name: 'Theirs, renamed' }),
    },
    'Again',
  );
  if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
    await page.click('#mPill');
  await fromGitMenu(page, /Pull \d+ from GitHub/);
  await until(async () => /Pulled\./.test(await myra()), 'the pull reads in first, then pulls');
  assert.strictEqual(git(repo, 'rev-parse', 'HEAD'), git(github, 'rev-parse', 'main'), 'and pulled');
  assert.deepStrictEqual(await open(), { x: moved, text: 'two, again' }, 'the words came in and the move stayed');
  const renamed = await page.evaluate(async () => (await window.Fenmyr.list()).find(b => b.id === 'theirs')?.name);
  assert.strictEqual(renamed, 'Theirs, renamed');
  await page.evaluate(repo => window.Fenmyr.gitStatus(repo), repo);
  assert.match(
    git(repo, 'status', '--porcelain'),
    /fenmyr\/boards\/mine\.json/,
    'this computer’s move is still to commit',
  );

  await page.keyboard.press('Control+z');
  await quiet(page, { motion: false });
  assert.deepStrictEqual(await open(), { x: 100, text: 'two, again' }, 'Undo takes back only this computer’s move');

  // what comes in while a person types on the board waits for them to leave the text, then lands around what they typed
  await page.locator('#cards [data-id="n1"] .note-body').dblclick();
  await page.keyboard.type(' typed');
  otherPushes(
    {
      'fenmyr/boards/mine.json': copy({
        ...mine,
        cards: [note('n1', 100, 'a1', 'one'), note('n2', 400, 'a2', 'third')],
      }),
    },
    'Third',
  );
  await page.evaluate(() => {
    for (const run of Reflect.get(window, '__hourly')) run();
  });
  await until(
    async () => git(repo, 'rev-parse', 'origin/main') === git(github, 'rev-parse', 'main'),
    'the hourly fetch reached GitHub',
  );
  await quiet(page, { motion: false });
  assert.strictEqual((await open()).text, 'two, again', 'nothing lands while the person types');
  assert.ok(
    await page.evaluate(() => document.activeElement?.closest('#cards [data-id="n1"]') !== null),
    'and the caret stays where they type',
  );
  await page.keyboard.press('Escape');
  await until(async () => (await open()).text === 'third', 'it lands once they leave the text');
  const typed = await page.evaluate(() => {
    const n1 = window.__fenmyr.curBoard()?.cards.find(c => c.id === 'n1');
    return n1 && 'body' in n1 ? n1.body : undefined;
  });
  assert.strictEqual(typed, ' typed', 'and what they typed stays');

  // this computer commits and pushes after the other computer did: the push is refused, and what the other computer pushed
  // comes in at once, with the Pull it asks for
  otherPushes({ 'fenmyr/boards/theirs.json': copy({ ...theirs, name: 'Theirs, moved on' }) }, 'Moved on');
  await page.evaluate(
    repo => window.Fenmyr.gitCommit({ root: repo, scope: { kind: 'project' }, message: 'Typed' }),
    repo,
  );
  // a redraw of the bar closes its menu, so the menu opens once the bar shows the commit
  // coming back to the window reads the repo again
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await until(
    async () => /1 commit to push/.test((await page.locator('#prGit').textContent()) ?? ''),
    'the git bar shows the commit',
  );
  await fromGitMenu(page, /Push main to GitHub/);
  await page.locator('#mcList .m-acts button.danger', { hasText: 'Push main to' }).last().click();
  await until(async () => /Pull first, then push again/.test(await myra()), 'the push is refused');
  await until(
    async () =>
      (await page.evaluate(async () => (await window.Fenmyr.list()).find(b => b.id === 'theirs')?.name)) ===
      'Theirs, moved on',
    'what the other computer pushed comes in',
  );
  await until(
    async () => /\d+ to pull/.test((await page.locator('#prGit').textContent()) ?? ''),
    'the git bar says what there is to pull',
  );
  await fromGitMenu(page, /Pull \d+ from GitHub/);
  await until(
    async () => /Pulled\./.test((await myra()).split('Pull first')[1] ?? ''),
    'and the Pull it asks for is there',
  );

  // the other computer words the same note this computer typed in: this computer's words stand, the other's wait on the
  // board, and Push asks for a look first
  otherPushes(
    {
      'fenmyr/boards/mine.json': copy({
        ...mine,
        cards: [{ ...note('n1', 100, 'a1', 'one'), body: 'from there' }, note('n2', 400, 'a2', 'third')],
      }),
    },
    'Same note',
  );
  await page.evaluate(() => {
    for (const run of Reflect.get(window, '__hourly')) run();
  });
  await until(
    async () => /1 change clashed with yours, so I kept yours for now/.test(await myra()),
    'the clash is said',
  );
  const kept = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard(),
      n1 = b?.cards.find(c => c.id === 'n1');
    return { body: n1 && 'body' in n1 ? n1.body : undefined, clashes: b?.clashes?.map(c => [c.kind, c.at.join('.')]) };
  });
  assert.deepStrictEqual(kept, { body: ' typed', clashes: [['field', 'card.n1.body']] }, 'this computer’s words stand');
  await fromGitMenu(page, /Push main to GitHub/);
  await until(async () => /Look at 1 board before pushing/.test(await myra()), 'Push asks for a look first');
  assert.doesNotMatch(
    (await myra()).split('clashed with yours').pop() ?? '',
    /Push main of /,
    'in place of the push question',
  );

  // the other computer moves a board into its Not synced folder, so it leaves the repo there: here it goes into this
  // computer's Not synced, with nothing to ask, since it was never taken out of the project
  const now = JSON.parse(fs.readFileSync(path.join(other, 'fenmyr/project.json'), 'utf8'));
  assert.ok(
    !now.folders.some((f: Item) => f.kind === 'notSynced'),
    'this computer’s Not synced never reached the repo',
  );
  otherPushes(
    {
      'fenmyr/boards/theirs.json': null,
      'fenmyr/project.json': JSON.stringify({
        ...now,
        order: { ...now.order, later: [] },
        gone: { ...now.gone, theirs: 'notSynced' },
      }),
    },
    'Not synced there',
  );
  // a fetch that fails is tried again in an hour; here, at once
  await until(async () => {
    if (git(repo, 'rev-parse', 'origin/main') === git(github, 'rev-parse', 'main')) return true;
    await page.evaluate(() => {
      for (const run of Reflect.get(window, '__hourly')) run();
    });
    return false;
  }, 'the hourly fetch reached GitHub');
  const inNotSynced = () =>
    page.evaluate(async () => {
      const lib = await window.Fenmyr.folders(),
        folders = lib && typeof lib === 'object' && 'folders' in lib && Array.isArray(lib.folders) ? lib.folders : [],
        ns = folders.filter(f => f && typeof f === 'object' && 'kind' in f && f.kind === 'notSynced'),
        board = (await window.Fenmyr.list()).find(b => b.id === 'theirs');
      return ns.length === 1 && 'id' in ns[0] && board?.folder === ns[0].id;
    });
  await until(inNotSynced, 'the board goes into this computer’s one Not synced folder');
  const stays = await page.evaluate(async () => (await window.Fenmyr.load('theirs'))?.clashes ?? 'none');
  assert.strictEqual(stays, 'none', 'the board stays, with no question about it');
  assert.doesNotMatch(await myra(), /out of the project/);
  console.log('READ IN OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
