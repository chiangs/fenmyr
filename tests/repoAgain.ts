// Linking a project to a repo that has its boards already (#1373), on real git: a bare remote for GitHub, this
// computer's clone, a fresh clone to link to again, and a second clone standing in for the other computer. What the
// repo holds, which version a merge starts from, that nothing newer on GitHub is replaced without a clash, that boards
// moved to Not synced meanwhile are noted as gone, and that all of this ends with the first read. No window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardCopy, copyText } from '../src/shared/boardCopy.ts';
import { mergeBoards } from '../src/shared/boardMerge.ts';
import type { Board, Incoming } from '../src/shared/ops.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-again-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
for (const [k, v] of Object.entries({ NAME: 'Test', EMAIL: 'test@example.com' })) {
  process.env[`GIT_AUTHOR_${k}`] = v;
  process.env[`GIT_COMMITTER_${k}`] = v;
}
const storage = await import('../src/host/storage.ts');
const { incoming, readOwnPush } = await import('../src/host/repoRead.ts');
const { heldAtHead } = await import('../src/host/repoAgain.ts');
const { isAgain, markRead, readAt } = await import('../src/host/repoReadAt.ts');
const git = await import('../src/host/git.ts');
const { default: P } = await import('../src/host/paths.ts');
fs.mkdirSync(P.boardsDir, { recursive: true });

const run = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
const init = (dir: string, ...more: string[]) => execFileSync('git', ['init', '-q', '-b', 'main', ...more, dir]);
const clone = (from: string, to: string) => execFileSync('git', ['clone', '-q', from, to], { stdio: 'ignore' });
const write = (dir: string, rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};
const commitFiles = (dir: string, files: Record<string, string>) => {
  for (const [rel, text] of Object.entries(files)) write(dir, rel, text);
  run(dir, 'add', '-A');
  run(dir, 'commit', '-q', '-m', 'there');
  return run(dir, 'rev-parse', 'HEAD');
};

const note = (body: string) => ({ id: 'n1', type: 'note', x: 0, y: 0, w: 10, h: 10, ord: 'a1', body });
const made = (id: string, folder: string, body: string) => ({
  id,
  v: 12,
  name: id,
  folder,
  cards: [note(body)],
  wires: [],
  tray: [],
});
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isBoard = (v: unknown): v is Board => isRecord(v) && typeof v.id === 'string';
const asBoard = (v: unknown) => (isBoard(v) ? v : null);
const words = (v: unknown) => {
  const card = isRecord(v) && Array.isArray(v.cards) ? v.cards[0] : null;
  return isRecord(card) ? card.body : undefined;
};
const folderIds = (v: unknown) =>
  isRecord(v) && Array.isArray(v.folders) ? v.folders.flatMap(f => (isRecord(f) ? [String(f.id)] : [])) : [];
const json = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));
const copyFile = (id: string) => `fenmyr/boards/${id}.json`;

const boardsIn = (r: Incoming) => (r.kind === 'read' ? r.boards : []);
const ids = (r: Incoming) =>
  boardsIn(r)
    .map(b => b.id)
    .sort();
const came = (r: Incoming, id: string) => {
  const b = boardsIn(r).find(x => x.id === id);
  assert.ok(b, `${id} comes to be read in; came: ${ids(r).join(', ') || 'nothing'}`);
  return b;
};
// what the page does with a board that came, against this computer's own
const merged = (r: Incoming, id: string) => {
  const b = came(r, id);
  return mergeBoards(asBoard(b.base), storage.load(id), asBoard(b.theirs));
};
const projectOfRead = (r: Incoming) => {
  assert.ok(r.kind === 'read' && r.project, 'the project file comes to be read in');
  return r.project;
};
const fetched = async (root: string) => {
  await git.fetchOrigin(root, null);
  return incoming(root);
};
const readIn = async (root: string) => {
  const r = await fetched(root);
  if (r.kind === 'read') await markRead(root, r.commit);
};

// One project on this computer and its repo. Every id carries the tag, so no scenario sees another's boards.
function world(tag: string) {
  const dir = path.join(work, tag),
    remote = path.join(dir, 'remote.git'),
    a = path.join(dir, 'a'),
    other = path.join(dir, 'other-computer');
  fs.mkdirSync(dir);
  init(remote, '--bare');
  clone(remote, a);
  const id = (name: string) => `${tag}-${name}`,
    project = id('p'),
    folders = [
      { id: id('f'), name: 'F', project },
      { id: id('g'), name: 'G', project },
      { id: id('ns'), name: 'Not synced', project, kind: 'notSynced' },
    ];
  const link = (repo: string | null, list = folders) =>
    storage.saveFolders({
      projects: [{ id: project, name: 'P', ...(repo ? { repo: { path: repo } } : {}) }],
      folders: list,
      order: {},
    });
  const save = (name: string, folder: string, body: string) => storage.save(made(id(name), id(folder), body));
  // what the gitPush handler does
  const push = async (root = a) => {
    await git.commit(root, { kind: 'project' }, `${tag} here`);
    const s = await git.push(root, null);
    assert.ok(s.kind === 'repo' && s.head, 'pushed');
    await readOwnPush(root, s.head);
    return s.head;
  };
  // linked, with these boards, committed, pushed and read
  const start = async (...names: string[]) => {
    link(a);
    for (const name of names) save(name, name === 'other' ? 'g' : 'f', 'one');
    const head = await push();
    await readIn(a);
    return head;
  };
  const there = (change: (dir: string) => void) => {
    if (fs.existsSync(other)) run(other, 'pull', '-q');
    else clone(remote, other);
    change(other);
    const head = commitFiles(other, {});
    run(other, 'push', '-q', 'origin', 'HEAD:main');
    return head;
  };
  const edited = (name: string, change: Record<string, unknown>) => (root: string) => {
    const file = path.join(root, copyFile(id(name))),
      was = json(file);
    assert.ok(isRecord(was));
    write(root, copyFile(id(name)), JSON.stringify({ ...was, ...change }));
  };
  const fresh = () => {
    const to = path.join(dir, 'fresh');
    clone(remote, to);
    return to;
  };
  return { dir, remote, a, id, folders, link, save, push, start, there, edited, fresh };
}
type World = ReturnType<typeof world>;

// the other computer renames a board and adds a folder with a board in it
const renameAndAdd = (w: World) =>
  w.there(root => {
    w.edited('plan', { name: 'Renamed there' })(root);
    const file = path.join(root, 'fenmyr/project.json'),
      project = json(file);
    assert.ok(isRecord(project) && Array.isArray(project.folders));
    project.folders.push({ id: w.id('new'), name: 'New', parent: null });
    write(root, 'fenmyr/project.json', JSON.stringify(project));
    write(root, copyFile(w.id('added')), copyText(boardCopy(made(w.id('added'), w.id('new'), 'there'))));
  });

const c = checks();

// Each link again is tried both ways: a fresh clone, and the folder the project was unlinked from. `again` links the
// project to it and says which it is. In a name, `*` stands for the folder.
type Run = (w: World, again: (list?: World['folders']) => string) => Promise<void>;
async function bothWays(name: string, tag: string, body: Run) {
  for (const fresh of [true, false])
    await c.check(name.replace('*', fresh ? 'a fresh clone' : 'the old folder'), () => {
      const w = world(`${tag}-${fresh ? 'fresh' : 'old'}`);
      return body(w, list => {
        const to = fresh ? w.fresh() : w.a;
        w.link(to, list);
        return to;
      });
    });
}

await c.check('what a repo holds is read from its last commit, with the working tree empty', async () => {
  const w = world('held');
  await w.start('plan', 'other');
  storage.save({ ...made(w.id('sub'), w.id('f'), 'one'), parent: w.id('plan') });
  await w.push();
  w.link(null);
  assert.ok(!fs.existsSync(path.join(w.a, copyFile(w.id('plan')))), 'the unlink cleared the working tree');
  const held = await heldAtHead(w.a);
  assert.deepStrictEqual(
    held.boards.sort((x, y) => x.id.localeCompare(y.id)),
    [
      { id: w.id('other'), folder: w.id('g'), parent: null },
      { id: w.id('plan'), folder: w.id('f'), parent: null },
      { id: w.id('sub'), folder: w.id('f'), parent: w.id('plan') },
    ],
  );
  assert.deepStrictEqual(held.folders.sort(), [w.id('f'), w.id('g')]);
});

await c.check('a Not synced folder is not among what a repo holds', async () => {
  const dir = path.join(work, 'held-ns');
  init(dir);
  commitFiles(dir, {
    [copyFile('b')]: copyText(boardCopy(made('b', 'f', 'one'))),
    'fenmyr/project.json': JSON.stringify({
      v: 1,
      folders: [
        { id: 'f', name: 'F', parent: null },
        { id: 'n', name: 'Not synced', parent: null, kind: 'notSynced' },
      ],
    }),
  });
  assert.deepStrictEqual((await heldAtHead(dir)).folders, ['f']);
});

await c.check('a repo with no commit, and a folder that is no repo, hold nothing', async () => {
  const empty = path.join(work, 'empty'),
    plain = path.join(work, 'plain');
  init(empty);
  fs.mkdirSync(plain);
  for (const dir of [empty, plain]) assert.deepStrictEqual(await heldAtHead(dir), { boards: [], folders: [] });
});

await bothWays('a push counted, nothing new on GitHub: nothing to read in from *', 'quiet', async (w, again) => {
  await w.start('plan');
  w.save('plan', 'f', 'two');
  w.save('late', 'f', 'made after the read');
  await w.push();
  w.link(null);
  w.save('plan', 'f', 'three');
  w.save('late', 'f', 'edited');
  assert.deepStrictEqual(await fetched(again()), { kind: 'none' });
});

await bothWays('both computers’ changes are kept, and the new folder comes in, in *', 'both', async (w, again) => {
  await w.start('plan', 'other');
  renameAndAdd(w);
  w.link(null);
  w.save('plan', 'f', 'reworded here');
  const to = again();
  const r = await fetched(to),
    base = came(r, w.id('plan')).base,
    m = merged(r, w.id('plan'));
  assert.deepStrictEqual([asBoard(base)?.name, words(base)], [w.id('plan'), 'one'], 'the version both last had');
  assert.deepStrictEqual([m.clashes, m.board?.name, words(m.board)], [[], 'Renamed there', 'reworded here']);
  const project = projectOfRead(r);
  assert.ok(!folderIds(project.base).includes(w.id('new')), 'the new folder is not in the shared version');
  assert.ok(folderIds(project.theirs).includes(w.id('new')), 'and is in GitHub’s');
  if (to === w.a) assert.strictEqual(came(r, w.id('added')).base, null, 'the new board has no shared version');
  else assert.strictEqual(words(json(path.join(to, copyFile(w.id('added'))))), 'there', 'it is in the folder');
});

await bothWays('no record: a board that differs is one clash, ours kept, in *', 'lost', async (w, again) => {
  await w.start('plan');
  w.link(null);
  w.save('plan', 'f', 'changed here');
  fs.rmSync(P.repoReadFile);
  // a record from another repo says nothing of this one
  const elsewhere = path.join(w.dir, 'elsewhere');
  init(elsewhere);
  await markRead(elsewhere, commitFiles(elsewhere, { 'README.md': 'another repo\n' }));
  const to = again();
  const r = await fetched(to),
    m = merged(r, w.id('plan'));
  assert.strictEqual(came(r, w.id('plan')).base, null);
  assert.deepStrictEqual([m.clashes.map(x => x.kind), words(m.board)], [['unrelated'], 'changed here']);
});

await c.check('with no record, GitHub’s change to a board untouched here comes in, and a same board not', async () => {
  const w = world('lost-untouched');
  await w.start('plan', 'other', 'same');
  w.there(w.edited('other', { cards: [note('changed there')] }));
  w.link(null);
  w.save('plan', 'f', 'changed here');
  fs.rmSync(P.repoReadFile);
  w.link(w.a);
  const r = await fetched(w.a),
    m = merged(r, w.id('other'));
  assert.deepStrictEqual([m.clashes, words(m.board)], [[], 'changed there']);
  assert.deepStrictEqual(ids(r), [w.id('other'), w.id('plan')], 'the same board does not come');
});

await bothWays('a board and folder deleted while unlinked come back in *', 'deleted', async (w, again) => {
  await w.start('plan', 'other');
  const left = w.folders.filter(f => f.id !== w.id('g'));
  w.link(null);
  storage.remove(w.id('other'));
  w.link(null, left);
  const to = again(left);
  const r = await fetched(to);
  if (to === w.a) assert.strictEqual(came(r, w.id('other')).base, null, 'it has no shared version');
  else assert.strictEqual(words(json(path.join(to, copyFile(w.id('other'))))), 'one', 'it is in the folder');
  const project = projectOfRead(r);
  assert.ok(folderIds(project.theirs).includes(w.id('g')), 'the folder is in GitHub’s project file');
  assert.ok(!folderIds(project.base).includes(w.id('g')), 'and not in the shared version');
});

await bothWays('a board moved to Not synced meanwhile is noted as gone, in *', 'ns', async (w, again) => {
  w.link(w.a);
  w.save('private', 'ns', 'never shared');
  await w.start('plan', 'other');
  w.link(null);
  w.save('other', 'ns', 'one');
  const to = again();
  await fetched(to);
  const file = json(path.join(to, 'fenmyr/project.json'));
  assert.deepStrictEqual(isRecord(file) && file.gone, { [w.id('other')]: 'notSynced' });
});

await c.check('once the link has been read, the next read is an ordinary one', async () => {
  const w = world('ended');
  await w.start('plan', 'other');
  renameAndAdd(w);
  w.link(null);
  w.link(w.a);
  const r = await fetched(w.a);
  assert.ok(r.kind === 'read', 'there is something to read in');
  await markRead(w.a, r.commit);
  storage.remove(w.id('other'));
  assert.deepStrictEqual(await fetched(w.a), { kind: 'none' }, 'a board deleted since does not come back');
});

await c.check('a link to a repo with no GitHub copy is over at the first read', async () => {
  const w = world('alone'),
    alone = path.join(w.dir, 'alone');
  init(alone);
  commitFiles(alone, { [copyFile(w.id('plan'))]: copyText(boardCopy(made(w.id('plan'), w.id('f'), 'one'))) });
  w.link(alone);
  assert.ok(isAgain(alone), 'the link is noted');
  assert.deepStrictEqual(await incoming(alone), { kind: 'none' });
  assert.ok(!isAgain(alone), 'and the note is gone');
});

await c.check('of the commits read for any folder, the newest in GitHub’s history is merged from', async () => {
  const w = world('newest');
  await w.start('plan');
  const between = w.there(w.edited('plan', { cards: [note('between')] })),
    newest = w.there(w.edited('plan', { cards: [note('two')] }));
  // the same project's boards read at later commits, in other folders: the newest is neither first nor last recorded
  for (const commit of [newest, between]) {
    const dir = path.join(w.dir, commit);
    clone(w.remote, dir);
    await markRead(dir, commit);
  }
  w.save('plan', 'f', 'two');
  w.link(null);
  w.save('plan', 'f', 'three');
  w.there(w.edited('plan', { name: 'Renamed there' }));
  const to = w.fresh();
  w.link(to);
  const r = await fetched(to),
    m = merged(r, w.id('plan'));
  assert.strictEqual(words(came(r, w.id('plan')).base), 'two');
  assert.deepStrictEqual([m.clashes, m.board?.name, words(m.board)], [[], 'Renamed there', 'three']);
});

await c.check('a first link on a computer with none of the boards takes them in without a clash', async () => {
  const w = world('first');
  w.there(root => {
    write(root, copyFile(w.id('plan')), copyText(boardCopy(made(w.id('plan'), w.id('f'), 'there'))));
    write(
      root,
      'fenmyr/project.json',
      JSON.stringify({ v: 1, folders: [{ id: w.id('f'), name: 'F', parent: null }], order: {}, gone: {} }),
    );
  });
  const to = w.fresh();
  w.link(to, []);
  const r = await fetched(to);
  for (const id of ids(r)) assert.deepStrictEqual(merged(r, id).clashes, [], id);
  const project = projectOfRead(r);
  assert.deepStrictEqual([folderIds(project.base), folderIds(project.theirs)], [[], [w.id('f')]]);
  assert.strictEqual(words(json(path.join(to, copyFile(w.id('plan'))))), 'there');
});

await c.check('a push counts as read unless another computer’s board or a link is still to be read', async () => {
  for (const stray of [false, true]) {
    const w = world(stray ? 'unread' : 'first-push');
    w.link(w.a);
    w.save('plan', 'f', 'one');
    if (stray) write(w.a, copyFile(w.id('stray')), JSON.stringify(made(w.id('stray'), w.id('f'), 'theirs')));
    await incoming(w.a);
    const pushed = await w.push();
    assert.strictEqual(readAt(w.a), stray ? undefined : pushed, `another computer’s board: ${stray}`);
  }
  const w = world('unread-link'),
    first = await w.start('plan');
  for (const to of [null, w.a]) w.link(to);
  w.save('plan', 'f', 'two');
  await w.push();
  assert.strictEqual(readAt(w.a), first, 'a link still to be read');
});
c.done();
fs.rmSync(work, { recursive: true, force: true });
