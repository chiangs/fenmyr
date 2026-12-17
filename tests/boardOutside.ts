// A linked repo's board changed by git in a terminal while the page has it open (#518), on real git, no window. The
// page's next save keeps both its own edit and the pulled one, and goes on keeping the pulled one until the page has
// taken it in; where both changed one thing the page's stands and the file's is kept as a clash; a checkout of an older
// commit is what the next save writes, so git sees nothing changed; a board Fenmyr has lost track of keeps the file's
// version as a clash; and the watcher names the board, but not while git runs with the boards aside.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { copyText } from '../src/shared/boardCopy.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-outside-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
for (const [k, v] of Object.entries({ NAME: 'Test', EMAIL: 'test@example.com' })) {
  process.env[`GIT_AUTHOR_${k}`] = v;
  process.env[`GIT_COMMITTER_${k}`] = v;
}
const storage = await import('../src/host/storage.ts');
const { watchBoards } = await import('../src/host/boardWatch.ts');
const { hold } = await import('../src/host/aside.ts');
const { whenBehind } = await import('../src/host/boardOutside.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo'),
  remote = path.join(work, 'remote.git'),
  other = path.join(work, 'other');
const gitIn = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const git = (...args: string[]) => gitIn(repo, ...args);
for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
storage.saveFolders({
  projects: [{ id: 'p', name: 'P', repo: { path: repo } }],
  folders: [{ id: 'f', name: 'F', project: 'p' }],
  order: {},
});

type Board = Record<string, unknown> & { id: string };
type Note = { id: string; type: 'note'; x: number; y: number; w: number; h: number; ord: string; body: string };
const note = (id: string, ord: string, body: string): Note => ({
  id,
  type: 'note',
  x: 0,
  y: 0,
  w: 200,
  h: 100,
  ord,
  body,
});
const board = (bodies: Record<string, string>, more: Record<string, unknown> = {}): Board => ({
  id: 'plan',
  v: 12,
  name: 'Plan',
  folder: 'f',
  cards: Object.entries(bodies).map(([id, body], i) => note(id, `a${i}`, body)),
  wires: [],
  tray: [],
  ...more,
});
const file = path.join(repo, 'fenmyr/boards/plan.json');
const bodiesIn = (b: unknown): Record<string, string> => {
  const cards = b && typeof b === 'object' && 'cards' in b && Array.isArray(b.cards) ? b.cards : [];
  return Object.fromEntries(cards.map((c: Note) => [c.id, c.body]));
};
const onDisk = () => bodiesIn(JSON.parse(fs.readFileSync(file, 'utf8')));
const clashesOf = (id = 'plan') => {
  const b = storage.load(id);
  return Array.isArray(b?.clashes) ? b.clashes : [];
};
// the other computer changes a note and pushes
const theyChange = (id: string, body: string) => {
  gitIn(other, 'pull', '-q', '--ff-only');
  const f = path.join(other, 'fenmyr/boards/plan.json'),
    b = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const c of b.cards) if (c.id === id) c.body = body;
  fs.writeFileSync(f, copyText(b));
  gitIn(other, 'commit', '-qam', `${id} there`);
  gitIn(other, 'push', '-q');
};

storage.save(board({ n1: 'one', n2: 'two' }));
git('add', '-A');
git('commit', '-qm', 'start');
git('remote', 'add', 'origin', remote);
git('push', '-q', '-u', 'origin', 'main');
execFileSync('git', ['clone', '-q', remote, other]);

const c = checks();
// the boards the page is told it is behind on
const told: string[] = [];
whenBehind(id => told.push(id));

// what the page has open: the board as it loaded it
let open = storage.load('plan');

await c.check(
  'a pull in a terminal under an open board: the next save keeps the page’s edit and the pulled one',
  () => {
    theyChange('n1', 'one, from there');
    open = storage.load('plan');
    git('pull', '-q', '--ff-only');
    storage.save(board({ n1: 'one', n2: 'two, mine' }));
    assert.deepStrictEqual(onDisk(), { n1: 'one, from there', n2: 'two, mine' });
    assert.deepStrictEqual(clashesOf(), []);
    assert.deepStrictEqual(told, ['plan'], 'the page is told it is behind');
  },
);

await c.check('saves go on keeping it until the page has taken it in, and the page’s typing is no clash', () => {
  storage.save(board({ n1: 'one', n2: 'two, mine and more' }));
  assert.deepStrictEqual(onDisk(), { n1: 'one, from there', n2: 'two, mine and more' });
  assert.deepStrictEqual(clashesOf(), []);
  assert.deepStrictEqual(told, ['plan'], 'once');
  // the page takes it in, then goes on editing the same note
  storage.save(board({ n1: 'one, from there', n2: 'two, mine and more' }));
  storage.save(board({ n1: 'one, from there, then mine', n2: 'two, mine and more' }));
  assert.deepStrictEqual(onDisk(), { n1: 'one, from there, then mine', n2: 'two, mine and more' });
  git('commit', '-qam', 'mine');
  git('push', '-q');
});

await c.check('both changed one note: the page’s words stand, and the file’s are a clash until the page has it', () => {
  theyChange('n2', 'two, there');
  git('pull', '-q', '--ff-only');
  storage.save(board({ n1: 'one, from there, then mine', n2: 'two, here' }));
  assert.deepStrictEqual(onDisk(), { n1: 'one, from there, then mine', n2: 'two, here' });
  const clashes = clashesOf();
  assert.deepStrictEqual(
    clashes.map(x => [x.kind, x.at, x.take?.[0]?.now]),
    [['field', ['card', 'n2', 'body'], 'two, there']],
  );
  // a save from a page that hasn't taken the clash in yet keeps it
  storage.save(board({ n1: 'one, from there, then mine', n2: 'two, here again' }));
  assert.strictEqual(clashesOf().length, 1, 'kept until the page has it');
  // the page has it, then the person settles it: it doesn't come back
  storage.save(board({ n1: 'one, from there, then mine', n2: 'two, here again' }, { clashes }));
  storage.save(board({ n1: 'one, from there, then mine', n2: 'two, here again' }));
  assert.deepStrictEqual(clashesOf(), []);
  git('commit', '-qam', 'mine again');
  git('push', '-q');
});

await c.check('a checkout of an older commit under the open board is what the next save writes', () => {
  const now = board({ n1: 'one, from there, then mine', n2: 'two, here again' });
  open = storage.load('plan');
  git('checkout', '-q', 'HEAD~1');
  // the page writes the board it had, as it does before taking a change in
  storage.save(now);
  assert.deepStrictEqual(onDisk(), { n1: 'one, from there, then mine', n2: 'two, there' });
  assert.strictEqual(git('status', '--porcelain'), '', 'nothing is written over');
  git('checkout', '-q', 'main');
  storage.save(board(bodiesIn(open)));
  assert.strictEqual(git('status', '--porcelain'), '');
});

await c.check('a board Fenmyr has lost track of keeps the file’s version as a clash, not written over', () => {
  // sixteen other boards saved since leave nothing known of this one
  for (let i = 0; i < 16; i++) storage.save({ ...board({ x: 'x' }), id: `other${i}` });
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('two, here again', 'two, by hand'));
  storage.save(board({ n1: 'one, from there, then mine', n2: 'two, here once more' }));
  assert.deepStrictEqual(onDisk(), { n1: 'one, from there, then mine', n2: 'two, here once more' });
  assert.deepStrictEqual(
    clashesOf().map(x => x.kind),
    ['unrelated'],
  );
});

await c.check(
  'the watcher names a board changed from outside, but not its own saves or what git does aside',
  async () => {
    const heard: string[][] = [];
    watchBoards(ids => heard.push(ids));
    // the page takes in the clash above, and the person settles it
    storage.save(board({ n1: 'one', n2: 'two' }, { clashes: clashesOf() }));
    storage.save(board({ n1: 'one', n2: 'two' }));
    // sleeps on purpose: the watcher waits half a second for more; nothing must be heard of Fenmyr's own save
    await pause(900);
    assert.deepStrictEqual(heard, []);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"one"', '"one, by hand"'));
    await eventually(() => heard, [['plan']], { label: 'the board changed from outside' });
    heard.length = 0;
    hold(repo, ['fenmyr/boards/plan.json'], []);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"one, by hand"', '"one, as git has it"'));
    // sleeps on purpose: what git does while the boards are aside must not be heard
    await pause(900);
    assert.deepStrictEqual(heard, []);
    storage.putBackAside(repo);
    // sleeps on purpose: the boards put back are Fenmyr's own
    await pause(900);
    assert.deepStrictEqual(heard, []);
    assert.deepStrictEqual(onDisk().n1, 'one, by hand');
    // heard of before Fenmyr knew what the page's version is built on, it still isn't written over
    storage.save(board({ n1: 'one, by hand', n2: 'two' }));
    for (let i = 0; i < 16; i++) storage.save({ ...board({ x: 'y' }), id: `other${i}` });
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"one, by hand"', '"one, by hand again"'));
    await eventually(() => heard, [['plan']], { label: 'the board changed from outside again' });
    storage.save(board({ n1: 'one, mine', n2: 'two' }));
    assert.deepStrictEqual(onDisk().n1, 'one, mine');
    assert.deepStrictEqual(
      clashesOf().map(x => x.kind),
      ['unrelated'],
    );
  },
);

c.done();
fs.rmSync(work, { recursive: true, force: true });
