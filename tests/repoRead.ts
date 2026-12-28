// Reading in another computer's boards from a project's repo (#518), on real git: a bare remote, this computer's clone,
// and a second clone standing in for the other computer. What is listed to read in, from which version; that a pull
// waits for boards not yet read in and sets this computer's boards aside around git; that this computer's own push never
// comes back; and that until it has read a repo, another computer's boards and folders there stay. The host's own
// files, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardCopy, copyText } from '../src/shared/boardCopy.ts';
import { SHARED } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-read-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
for (const [k, v] of Object.entries({ NAME: 'Test', EMAIL: 'test@example.com' })) {
  process.env[`GIT_AUTHOR_${k}`] = v;
  process.env[`GIT_COMMITTER_${k}`] = v;
}
const storage = await import('../src/host/storage.ts');
const { incoming, pullAfterRead, takeTheirsAfterRead } = await import('../src/host/repoRead.ts');
const { markRead } = await import('../src/host/repoReadAt.ts');
const git = await import('../src/host/git.ts');
const { ATTRIBUTES } = await import('../src/host/protoStarter.ts');
const { default: P } = await import('../src/host/paths.ts');
fs.mkdirSync(P.boardsDir, { recursive: true });

const run = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
const remote = path.join(work, 'remote.git'),
  there = path.join(work, 'there'),
  here = path.join(work, 'here');
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
execFileSync('git', ['clone', '-q', remote, there]);

type Board = Record<string, unknown>;
const made = (id: string, more: Board = {}): Board => ({
  id,
  v: 12,
  name: id,
  folder: 'f',
  cards: [],
  wires: [],
  tray: [],
  ...more,
});
const write = (dir: string, rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};
const copy = (b: Board) => copyText(boardCopy(b));
const theirFile = { v: 1, folders: [{ id: 'f', name: 'F', parent: null }], order: { f: ['y', 'x'] }, gone: {} };
// the other computer writes copies and pushes them
const push = (files: Record<string, string>, message: string) => {
  for (const [rel, text] of Object.entries(files)) write(there, rel, text);
  run(there, 'add', '-A');
  run(there, 'commit', '-q', '-m', message);
  run(there, 'push', '-q', 'origin', 'HEAD:main');
  return run(there, 'rev-parse', 'HEAD');
};
const board = (b: Board) => storage.save(b);
const fetched = async () => {
  await git.fetchOrigin(here, null);
  return incoming(here);
};
const ids = (r: Awaited<ReturnType<typeof incoming>>) => (r.kind === 'read' ? r.boards.map(b => b.id).sort() : []);
const named = (r: Awaited<ReturnType<typeof incoming>>, id: string) =>
  r.kind === 'read' ? r.boards.find(b => b.id === id) : undefined;

const yWas = made('y', { name: 'Y as both had it' });
const picture = `${'d'.repeat(64)}.png`,
  xWithPicture = made('x', {
    cards: [{ id: 'i', type: 'image', x: 0, y: 0, w: 10, h: 10, ord: 'a1', src: `fenmyrmedia://media/${picture}` }],
  });
// a repo Fenmyr made has prototypes/.gitattributes, so git on Windows puts a prototype's file back with the bytes it holds
push(
  {
    'README.md': 'hello\n',
    [SHARED.attributes]: ATTRIBUTES,
    'fenmyr/boards/y.json': copy(yWas),
    'fenmyr/project.json': JSON.stringify(theirFile),
  },
  'Y',
);
execFileSync('git', ['clone', '-q', remote, here]);
storage.saveFolders({
  projects: [{ id: 'p', name: 'P', repo: { path: here } }],
  folders: [{ id: 'f', name: 'F', project: 'p' }],
  order: { f: ['y'] },
});
// this computer's own part of Y, which its copy in the repo leaves out
storage.save({ ...yWas, chatDraft: 'a draft' });

const c = checks();
await c.check('a repo with no GitHub copy has nothing to read in', async () => {
  const alone = path.join(work, 'alone');
  execFileSync('git', ['init', '-q', '-b', 'main', alone]);
  assert.deepStrictEqual(await incoming(alone), { kind: 'none' });
});

let read = '';
await c.check(
  'the first read takes a board this computer lacks as new, and one it has from the version both had',
  async () => {
    read = push(
      {
        'fenmyr/boards/x.json': copy(xWithPicture),
        'fenmyr/boards/y.json': copy(made('y', { name: 'Y there' })),
        [`fenmyr/media/${picture}`]: 'a picture',
      },
      'X',
    );
    const r = await fetched();
    assert.strictEqual(r.kind === 'read' && r.commit, read);
    assert.deepStrictEqual(ids(r), ['x', 'y']);
    assert.deepStrictEqual([named(r, 'x')?.base, named(r, 'y')?.base], [null, boardCopy(yWas)]);
    assert.strictEqual(r.kind === 'read' && r.project, null, 'Y is here, so the project file is this computer’s too');
    const kept = fs.readdirSync(path.join(P.originalsDir, 'boards'));
    assert.deepStrictEqual(
      kept.map(f => f.split('.')[0]),
      ['y'],
      'Y is kept as it was before the page merges into it; X is new here, so there is nothing to keep',
    );
    const original = JSON.parse(fs.readFileSync(path.join(P.originalsDir, 'boards', kept[0] ?? ''), 'utf8'));
    assert.deepStrictEqual(
      [original.name, original.chatDraft],
      ['Y as both had it', 'a draft'],
      'kept whole, with this computer’s part',
    );
    assert.strictEqual(fs.readFileSync(path.join(here, 'fenmyr/media', picture), 'utf8'), 'a picture');
    assert.ok(!fs.existsSync(path.join(P.mediaDir, picture)), 'X’s picture is in the repo it lives in, once');
  },
);

await c.check('until it has read the repo, this computer leaves another computer’s copies and folders alone', () => {
  storage.saveFolders({
    projects: [{ id: 'p', name: 'P', repo: { path: here } }],
    folders: [],
    order: {},
  });
  run(here, 'checkout', '-q', 'origin/main', '--', 'fenmyr');
  assert(fs.existsSync(path.join(here, 'fenmyr/boards/x.json')), 'the other computer’s copy stays');
  const file = JSON.parse(fs.readFileSync(path.join(here, 'fenmyr/project.json'), 'utf8'));
  assert.deepStrictEqual(
    [file.folders.map((f: Board) => f.id), 'x' in file.gone],
    [['f'], false],
    'the folder this computer doesn’t know stays, and X isn’t taken as deleted',
  );
  run(here, 'checkout', '-q', 'HEAD', '--', 'fenmyr');
  run(here, 'clean', '-fdq', '--', 'fenmyr');
  storage.saveFolders({
    projects: [{ id: 'p', name: 'P', repo: { path: here } }],
    folders: [{ id: 'f', name: 'F', project: 'p' }],
    order: { f: ['y'] },
  });
});

await c.check(
  'a pull waits for boards not yet read in, then goes through around this computer’s own boards',
  async () => {
    board(made('y', { name: 'Y here' }));
    assert.deepStrictEqual(await pullAfterRead(here, null), { kind: 'readFirst' });
    assert.notStrictEqual(run(here, 'rev-parse', 'HEAD'), read, 'nothing pulled');
    // what the page does on reading in: the boards merged and saved, then the read recorded
    storage.save(xWithPicture);
    await markRead(here, read);
    assert.deepStrictEqual(await incoming(here), { kind: 'none' });
    assert.deepStrictEqual(await pullAfterRead(here, null), { kind: 'pulled' });
    assert.strictEqual(run(here, 'rev-parse', 'HEAD'), read);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(here, 'fenmyr/boards/y.json'), 'utf8')).name, 'Y here');
    assert.match(run(here, 'status', '--porcelain'), /fenmyr\/boards\/y\.json/);
  },
);

await c.check('this computer’s own push never comes back to be read in', async () => {
  await git.commit(here, { kind: 'project' }, 'Y here');
  run(here, 'push', '-q', 'origin', 'HEAD:main');
  assert.deepStrictEqual(await fetched(), { kind: 'none' });
});

await c.check(
  'a rebase stopped on boards takes GitHub’s for them and goes on; the boards are this computer’s again',
  async () => {
    run(there, 'pull', '-q', '--rebase');
    board(made('y', { name: 'Y here again' }));
    await git.commit(here, { kind: 'project' }, 'Y here again');
    read = push({ 'fenmyr/boards/y.json': copy(made('y', { name: 'Y there again' })) }, 'Y there again');
    const r = await fetched();
    const was = named(r, 'y')?.base;
    assert.deepStrictEqual(
      [ids(r), typeof was === 'object' && was !== null && 'name' in was && was.name],
      [['y'], 'Y here'],
    );
    await markRead(here, read);
    assert.deepStrictEqual(await pullAfterRead(here, null), { kind: 'pulled' });
    assert.strictEqual(run(here, 'rev-parse', 'HEAD'), read, 'the commit with only boards had nothing left');
    assert.strictEqual(
      JSON.parse(fs.readFileSync(path.join(here, 'fenmyr/boards/y.json'), 'utf8')).name,
      'Y here again',
    );
  },
);

await c.check('a rebase stopped on anything else is still a clash, with nothing changed', async () => {
  write(here, 'prototypes/a/index.html', 'mine\n');
  await git.commit(here, { kind: 'project' }, 'mine');
  const mine = run(here, 'rev-parse', 'HEAD');
  push({ 'prototypes/a/index.html': 'theirs\n' }, 'theirs');
  assert.deepStrictEqual(await fetched(), { kind: 'none' }, 'no boards changed');
  assert.deepStrictEqual(await pullAfterRead(here, null), { kind: 'conflict', files: ['prototypes/a/index.html'] });
  assert.strictEqual(run(here, 'rev-parse', 'HEAD'), mine);
});

await c.check('taking GitHub’s version after that clash keeps this computer’s boards in the folder', async () => {
  board(made('y', { name: 'Y not committed' }));
  assert.strictEqual((await takeTheirsAfterRead(here)).kind, 'repo');
  assert.strictEqual(run(here, 'rev-parse', 'HEAD'), run(here, 'rev-parse', 'origin/main'));
  assert.strictEqual(fs.readFileSync(path.join(here, 'prototypes/a/index.html'), 'utf8'), 'theirs\n');
  assert.strictEqual(
    JSON.parse(fs.readFileSync(path.join(here, 'fenmyr/boards/y.json'), 'utf8')).name,
    'Y not committed',
  );
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
