// A board of a linked project lives in its repo (#518): every kind of card is saved there, with this computer's part
// in Fenmyr's folder, and loads as it was saved, unknown fields and all. A board whose home changes moves as one file
// with each picture once; a move that fails part-way loses nothing; the sweep keeps what only a repo board names; a pull
// or reset keeps the boards not committed yet; the watcher hears a repo board changed from outside; and a project that
// lets go of its repo gets its boards back whole. The host's own files, on real git, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { copyText } from '../src/shared/boardCopy.ts';
import { allCardTypes } from '../src/shared/cardTypes.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-home-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
for (const [k, v] of Object.entries({ NAME: 'Test', EMAIL: 'test@example.com' })) {
  process.env[`GIT_AUTHOR_${k}`] = v;
  process.env[`GIT_COMMITTER_${k}`] = v;
}
const storage = await import('../src/host/storage.ts');
const { pullAfterRead } = await import('../src/host/repoRead.ts');
const { watchBoards } = await import('../src/host/boardWatch.ts');
const { moveFile } = await import('../src/host/boardPlaces.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo'),
  remote = path.join(work, 'remote.git');
const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });

type Item = Record<string, unknown>;
const library = (linked: boolean) =>
  storage.saveFolders({
    projects: [{ id: 'p', name: 'P', ...(linked ? { repo: { path: repo } } : {}) }],
    folders: [
      { id: 'f', name: 'F', project: 'p' },
      { id: 'ns', name: 'Not synced', project: 'p', kind: 'notSynced' },
    ],
    order: {},
  });
const url = (name: string) => `fenmyrmedia://media/${name}`;
const inRepo = (rel: string) => path.join(repo, 'fenmyr', rel);
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
// every file of that name under the data folder and the repo, git's own store left out
const everywhere = (name: string) =>
  fs
    .readdirSync(work, { recursive: true, encoding: 'utf8' })
    .filter(f => path.basename(f) === name && !f.split(path.sep).includes('.git'))
    .map(f => path.join(work, f))
    .sort();
const aged = (file: string, days: number) => {
  const t = new Date(Date.now() - days * 86400 * 1000);
  fs.utimesSync(file, t, t);
};
const picture = (name: string, days = 0) => {
  fs.writeFileSync(path.join(P.mediaDir, name), `bytes of ${name}`);
  aged(path.join(P.mediaDir, name), days);
};
const as = (x: unknown) => JSON.parse(JSON.stringify(x));
const card = (id: string, type: string, more: Item = {}) => ({ id, type, x: 0, y: 0, w: 10, h: 10, ...more });

const c = checks();

await c.check('every kind of card loads as it was saved, and the repo holds nothing that is this computer’s', () => {
  library(true);
  const board = {
    id: 'every',
    v: 12,
    name: 'Every',
    folder: 'f',
    view: { x: 1, y: 2, zoom: 1.5 },
    chat: [{ who: 'me', text: 'mine' }],
    chats: [{ id: 'c1', msgs: [] }],
    chatDraft: 'half a thought',
    vaultAccess: [{ vault: 'v1', folders: ['notes'], ai: true }],
    clashes: [{ kind: 'field', card: 'c0', at: 1 }],
    cards: [
      ...allCardTypes().map((type, i) => card(`c${i}`, type, { title: type })),
      card('vn', 'vaultNote', { vault: 'v1', path: 'a.md', excerpt: 'the note’s words', props: [['k', 'v']] }),
      card('vd', 'video', { src: url('clip.mp4'), poster: url('still.png'), title: 'Clip' }),
      card('was', 'video', { notIncluded: true, title: 'Left out of a zip' }),
      card('odd', 'fromLater', { original: card('odd', 'vaultNote', { excerpt: 'inside', vault: 'v1' }) }),
    ],
    wires: [{ id: 'w', a: 'c0', b: 'c1' }],
    tray: [card('tv', 'vaultNote', { excerpt: 'in Unsorted' })],
  };
  storage.save(board);
  assert.deepStrictEqual(storage.load('every'), as(board));
  assert.deepStrictEqual(everywhere('every.json'), [path.join(P.hereDir, 'every.json'), inRepo('boards/every.json')]);
  const shared = read(inRepo('boards/every.json')),
    text = JSON.stringify(shared);
  for (const mine of ['view', 'chat', 'chats', 'chatDraft', 'vaultAccess', 'clashes'])
    assert.ok(!(mine in shared), `${mine} stays on this computer`);
  for (const words of ['the note’s words', 'clip.mp4', 'still.png', 'inside', 'in Unsorted'])
    assert.ok(!text.includes(words), `${words} stays on this computer`);
  const row = storage.list().find(b => b.id === 'every');
  assert.deepStrictEqual([row?.vaultAccess, row?.clashes], [[{ vault: 'v1', ai: true }], 1]);
});

await c.check('fields this build doesn’t know survive both ways, and reach the repo', () => {
  const board = {
    id: 'later',
    v: 99,
    name: 'Later',
    folder: 'f',
    fromLater: { a: [1, 2] },
    cards: [card('n', 'note', { body: 'hi', fromLater: 'kept' })],
    wires: [],
  };
  storage.save(board);
  assert.deepStrictEqual(storage.load('later'), as(board));
  const shared = read(inRepo('boards/later.json'));
  assert.deepStrictEqual([shared.fromLater, shared.cards[0]?.fromLater], [{ a: [1, 2] }, 'kept']);
});

const mover = (folder: string | null, more: Item = {}) => ({
  id: 'mover',
  v: 12,
  name: 'Mover',
  folder,
  chat: [{ text: 'mine' }],
  cards: [card('i', 'image', { src: url('own.png') }), card('j', 'image', { src: url('both.png') })],
  wires: [],
  ...more,
});
await c.check('linking a project moves its board, the board inside it and its pictures into the repo, once', () => {
  library(false);
  picture('own.png');
  picture('both.png');
  storage.save(mover('f'));
  storage.save({ id: 'inner', v: 12, name: 'Inner', parent: 'mover', cards: [], wires: [] });
  storage.save({
    id: 'stays',
    v: 12,
    name: 'Stays',
    folder: 'ns',
    cards: [card('k', 'image', { src: url('both.png') })],
  });
  assert.deepStrictEqual(everywhere('mover.json'), [path.join(P.boardsDir, 'mover.json')]);
  library(true);
  assert.deepStrictEqual(everywhere('mover.json'), [path.join(P.hereDir, 'mover.json'), inRepo('boards/mover.json')]);
  assert.deepStrictEqual(everywhere('inner.json'), [path.join(P.hereDir, 'inner.json'), inRepo('boards/inner.json')]);
  assert.deepStrictEqual(everywhere('own.png'), [inRepo('media/own.png')], 'moved, since nothing else names it');
  assert.deepStrictEqual(
    everywhere('both.png'),
    [path.join(P.mediaDir, 'both.png'), inRepo('media/both.png')],
    'copied, since a board in Fenmyr’s folder names it too',
  );
  assert.deepStrictEqual(storage.load('mover'), as(mover('f')));
  assert.ok(
    fs.readdirSync(path.join(P.originalsDir, 'boards')).some(f => f.startsWith('mover.')),
    'kept as it was before it left',
  );
});
await c.check('a board moved into Not synced comes back as one file, with the board inside and its pictures', () => {
  storage.save(mover('ns'));
  assert.deepStrictEqual(everywhere('mover.json'), [path.join(P.boardsDir, 'mover.json')]);
  assert.deepStrictEqual(everywhere('inner.json'), [path.join(P.boardsDir, 'inner.json')]);
  assert.deepStrictEqual(everywhere('own.png'), [path.join(P.mediaDir, 'own.png')]);
  assert.deepStrictEqual(everywhere('both.png'), [path.join(P.mediaDir, 'both.png')]);
  assert.deepStrictEqual(read(inRepo('project.json')).gone, { inner: 'notSynced', mover: 'notSynced' });
  assert.deepStrictEqual(storage.load('mover'), as(mover('ns')));
  storage.save(mover('f'));
  assert.deepStrictEqual(read(inRepo('project.json')).gone, {}, 'and back, it is no longer gone');
});

await c.check('a picture the repo has, left in Fenmyr’s folder too, goes from there when nothing else names it', () => {
  // as the copies made before boards lived in their repo left them
  picture('left.png');
  fs.copyFileSync(path.join(P.mediaDir, 'left.png'), inRepo('media/left.png'));
  storage.save(
    mover('f', { cards: [card('l', 'image', { src: url('left.png') }), card('j', 'image', { src: url('both.png') })] }),
  );
  assert.deepStrictEqual(everywhere('left.png'), [inRepo('media/left.png')]);
  assert.strictEqual(everywhere('both.png').length, 2, 'one a board in Fenmyr’s folder names stays in both');
});

// The disk refuses to write or remove anything in a folder while run runs. Not chmod: CI's container runs as root,
// which a read-only folder doesn't stop.
function refusing(dir: string, run: () => void) {
  const refuse = (p: unknown) => {
    if (typeof p === 'string' && (p === dir || p.startsWith(`${dir}${path.sep}`)))
      throw Object.assign(new Error(`EACCES: permission denied, '${p}'`), { code: 'EACCES' });
  };
  const { rmSync, writeFileSync, renameSync, copyFileSync } = fs;
  Object.assign(fs, {
    rmSync: (...a: Parameters<typeof rmSync>) => {
      refuse(a[0]);
      rmSync(...a);
    },
    writeFileSync: (...a: Parameters<typeof writeFileSync>) => {
      refuse(a[0]);
      writeFileSync(...a);
    },
    renameSync: (...a: Parameters<typeof renameSync>) => {
      refuse(a[0]);
      refuse(a[1]);
      renameSync(...a);
    },
    copyFileSync: (...a: Parameters<typeof copyFileSync>) => {
      refuse(a[1]);
      copyFileSync(...a);
    },
  });
  try {
    run();
  } finally {
    Object.assign(fs, { rmSync, writeFileSync, renameSync, copyFileSync });
  }
}

await c.check('a move that fails part-way loses nothing, and the next settle finishes it', () => {
  // the old file can't be taken away: the board is in both places, then in one
  library(false);
  storage.save(mover('f', { name: 'Half' }));
  refusing(P.boardsDir, () => library(true));
  assert.deepStrictEqual(everywhere('mover.json'), [
    path.join(P.boardsDir, 'mover.json'),
    path.join(P.hereDir, 'mover.json'),
    inRepo('boards/mover.json'),
  ]);
  assert.strictEqual(storage.load('mover')?.name, 'Half');
  storage.settle();
  assert.deepStrictEqual(everywhere('mover.json'), [path.join(P.hereDir, 'mover.json'), inRepo('boards/mover.json')]);
  assert.deepStrictEqual(storage.load('mover'), as(mover('f', { name: 'Half' })));
  // the repo can't be written: the save waits in Fenmyr's folder, then goes home
  refusing(inRepo('boards'), () => storage.save(mover('f', { name: 'Waited' })));
  assert.strictEqual(storage.load('mover')?.name, 'Waited');
  storage.settle();
  assert.deepStrictEqual(everywhere('mover.json'), [path.join(P.hereDir, 'mover.json'), inRepo('boards/mover.json')]);
  assert.strictEqual(storage.load('mover')?.name, 'Waited');
});

await c.check('a picture moved to another drive is copied whole, then taken from where it was', () => {
  const other = fs.existsSync('/dev/shm') ? fs.mkdtempSync('/dev/shm/fenmyr-home-') : null;
  // with no second drive here, there is nothing to cross
  if (!other || fs.statSync(other).dev === fs.statSync(work).dev) return;
  try {
    const from = path.join(other, 'far.png'),
      to = path.join(work, 'moved', 'far.png');
    fs.writeFileSync(from, 'far away');
    moveFile(from, to);
    assert.deepStrictEqual([fs.existsSync(from), fs.readFileSync(to, 'utf8')], [false, 'far away']);
  } finally {
    fs.rmSync(other, { recursive: true, force: true });
  }
});

await c.check('the sweep keeps a picture only a repo board names, and takes away what no board does', () => {
  // as git leaves them: a board naming a picture that is only in Fenmyr's folder, one the repo has twice, and a stray
  const swept = {
    id: 'swept',
    v: 12,
    name: 'Swept',
    folder: 'f',
    cards: [card('a', 'image', { src: url('only.png') }), card('b', 'image', { src: url('twice.png') })],
    wires: [],
  };
  fs.writeFileSync(inRepo('boards/swept.json'), copyText(swept));
  picture('only.png', 5);
  picture('twice.png', 5);
  fs.copyFileSync(path.join(P.mediaDir, 'twice.png'), inRepo('media/twice.png'));
  fs.writeFileSync(inRepo('media/stray.png'), 'stray');
  aged(inRepo('media/stray.png'), 5);
  storage.sweepMedia([]);
  assert.deepStrictEqual(everywhere('only.png'), [path.join(P.mediaDir, 'only.png')]);
  assert.deepStrictEqual(everywhere('twice.png'), [inRepo('media/twice.png')]);
  assert.deepStrictEqual(everywhere('stray.png'), []);
  assert.ok(everywhere('own.png').includes(inRepo('media/own.png')), 'a picture a repo board uses stays');
});

await c.check(
  'a pull keeps the boards and pictures not committed yet, and what was deleted stays deleted',
  async () => {
    storage.save({ id: 'gone', v: 12, name: 'Gone', folder: 'f', cards: [], wires: [] });
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    git('add', '-A');
    git('commit', '-qm', 'start');
    git('remote', 'add', 'origin', remote);
    git('push', '-q', '-u', 'origin', 'main');
    picture('new.png');
    storage.save(mover('f', { name: 'Not committed' }));
    storage.save({
      id: 'fresh',
      v: 12,
      name: 'Fresh',
      folder: 'f',
      cards: [card('n', 'image', { src: url('new.png') })],
    });
    storage.remove('gone');
    assert.deepStrictEqual(await pullAfterRead(repo, null), { kind: 'pulled' });
    assert.strictEqual(storage.load('mover')?.name, 'Not committed');
    assert.strictEqual(storage.load('fresh')?.name, 'Fresh');
    assert.deepStrictEqual(everywhere('new.png'), [inRepo('media/new.png')]);
    assert.deepStrictEqual(everywhere('gone.json'), []);
    assert.match(git('status', '--porcelain'), /D fenmyr\/boards\/gone\.json/);
  },
);

await c.check('the watcher hears a repo board changed from outside, and not Fenmyr’s own save', async () => {
  let heard = 0;
  watchBoards(() => heard++);
  storage.save(mover('f', { name: 'Saved here' }));
  // sleeps on purpose: nothing should be heard, and the watcher waits half a second for writes to settle
  await pause(1200);
  assert.strictEqual(heard, 0, 'Fenmyr’s own save is not news');
  const file = inRepo('boards/mover.json');
  fs.writeFileSync(file, copyText({ ...read(file), name: 'Changed in a terminal' }));
  await eventually(() => heard, 1, { label: 'the change is heard' });
});

await c.check('removing a board takes its file and this computer’s part, and says it was deleted', () => {
  storage.remove('fresh');
  assert.deepStrictEqual(everywhere('fresh.json'), []);
  assert.strictEqual(read(inRepo('project.json')).gone.fresh, 'deleted');
});

await c.check(
  'a repo’s folder that is away keeps its boards listed; one deleted then is taken out when it is back',
  () => {
    const listed = () => storage.list().map(b => b.id);
    assert.ok(listed().includes('every'));
    fs.renameSync(repo, `${repo}-away`);
    try {
      assert.ok(listed().includes('every') && listed().includes('later'), 'listed as last seen');
      storage.remove('later');
      assert.ok(listed().includes('every') && !listed().includes('later'));
    } finally {
      fs.renameSync(`${repo}-away`, repo);
    }
    assert.ok(!storage.list().some(b => b.id === 'later'));
    assert.deepStrictEqual(everywhere('later.json'), []);
    assert.strictEqual(read(inRepo('project.json')).gone.later, 'deleted');
  },
);

await c.check('a project that lets go of its repo gets its boards back whole; the repo keeps its files', () => {
  const before = fs.readFileSync(inRepo('boards/every.json'), 'utf8');
  library(false);
  assert.deepStrictEqual(storage.load('every')?.chat, [{ who: 'me', text: 'mine' }]);
  assert.ok(fs.existsSync(path.join(P.boardsDir, 'every.json')));
  assert.ok(!fs.existsSync(path.join(P.hereDir, 'every.json')));
  assert.strictEqual(fs.readFileSync(inRepo('boards/every.json'), 'utf8'), before);
  assert.deepStrictEqual(everywhere('own.png').length, 2, 'its pictures come back too, as copies');
});

await c.check('a number JSON can’t hold reads back the same from either home', () => {
  const odd = (id: string, folder: string | null) => ({
    id,
    v: 12,
    name: id,
    folder,
    cards: [card('n', 'note', { x: Number.NaN, w: Number.POSITIVE_INFINITY })],
  });
  library(true);
  storage.save(odd('oddRepo', 'f'));
  storage.save(odd('oddHere', null));
  assert.ok(fs.existsSync(inRepo('boards/oddRepo.json')) && fs.existsSync(path.join(P.boardsDir, 'oddHere.json')));
  const cards = (id: string) => storage.load(id)?.cards;
  assert.deepStrictEqual(cards('oddRepo'), cards('oddHere'));
  const text = JSON.stringify(cards('oddRepo'));
  assert.ok(text.includes('"w":0') && text.includes('"x":0'), text);
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
