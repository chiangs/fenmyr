// When the first read after a link is owed, and what it holds back (#1373), on real git with no window. A repo with no
// commit owes none. While one is owed, the project's boards are neither committed nor pushed. A read that finds only this
// computer's own push records it, and a board taken out here while the folder was away isn't brought back when the
// folder is chosen where it is now. What a repo holds is what a pull would leave: not a board one side took out, and one
// a side added, or put back. A branch that follows none is read against origin's of the same name.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-owed-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
for (const [k, v] of Object.entries({ NAME: 'Test', EMAIL: 'test@example.com' })) {
  process.env[`GIT_AUTHOR_${k}`] = v;
  process.env[`GIT_COMMITTER_${k}`] = v;
}
const storage = await import('../src/host/storage.ts');
const { incoming, refuseUnread } = await import('../src/host/repoRead.ts');
const { isAgain, markRead, readAt } = await import('../src/host/repoReadAt.ts');
const { heldIn } = await import('../src/host/repoAgain.ts');
const git = await import('../src/host/git.ts');
const { default: P } = await import('../src/host/paths.ts');
fs.mkdirSync(P.boardsDir, { recursive: true });

const run = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
const remote = path.join(work, 'remote.git'),
  first = path.join(work, 'first'),
  moved = path.join(work, 'moved');
execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
execFileSync('git', ['clone', '-q', remote, first], { stdio: 'ignore' });
const link = (repo: string | null) =>
  storage.saveFolders({
    projects: [{ id: 'p', name: 'P', ...(repo ? { repo: { path: repo } } : {}) }],
    folders: [{ id: 'f', name: 'F', project: 'p' }],
    order: {},
  });
const save = (id: string, name = id) => storage.save({ id, v: 12, name, folder: 'f', cards: [], wires: [], tray: [] });
const REFUSED = { name: 'HostError', code: 'refused' };

// the other computer, which changes what is on GitHub
const there = path.join(work, 'there');
const pushThere = (change: (boards: string) => void) => {
  if (fs.existsSync(there)) run(there, 'pull', '-q');
  else execFileSync('git', ['clone', '-q', remote, there]);
  change(path.join(there, 'fenmyr/boards'));
  run(there, 'add', '-A');
  run(there, 'commit', '-qm', 'there');
  run(there, 'push', '-q');
};

const c = checks();
await c.check('a repo with no commit owes no read, and one with a commit does', async () => {
  link(first);
  assert.ok(!isAgain(first));
  save('plan');
  save('gone');
  await git.commit(first, { kind: 'project' }, 'one');
  await git.push(first, null);
  link(null);
  link(first);
  assert.ok(isAgain(first));
});

await c.check('boards are refused while GitHub has some to read in, and not when it has nothing new', async () => {
  await refuseUnread(first);
  assert.ok(!isAgain(first), 'nothing was new, so nothing is owed');
  link(null);
  pushThere(boards => {
    const file = path.join(boards, 'plan.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), name: 'Renamed there' }));
  });
  link(first);
  run(first, 'fetch', '-q');
  await assert.rejects(refuseUnread(first), REFUSED);
  run(first, 'pull', '-q');
  await incoming(first);
  await markRead(first, run(first, 'rev-parse', '@{u}'));
  await refuseUnread(first);
});

await c.check('a read that finds only this computer’s own push records it', async () => {
  save('plan', 'Renamed');
  await git.commit(first, { kind: 'project' }, 'two');
  run(first, 'push', '-q');
  const pushed = run(first, 'rev-parse', 'HEAD');
  assert.notStrictEqual(readAt(first), pushed);
  assert.deepStrictEqual(await incoming(first), { kind: 'none' });
  assert.strictEqual(readAt(first), pushed);
});

await c.check('a board taken out while linked stays out when the moved folder is chosen again', async () => {
  storage.remove('gone');
  fs.renameSync(first, moved);
  link(moved);
  assert.ok(isAgain(moved));
  assert.deepStrictEqual(
    (await heldIn(moved)).boards.map(b => b.id),
    ['plan'],
    'nor is it asked about',
  );
  const r = await incoming(moved);
  assert.deepStrictEqual(r.kind === 'read' ? r.boards.map(b => b.id) : [], []);
});

const held = async (root: string) => {
  run(root, 'fetch', '-q');
  return (await heldIn(root)).boards.map(b => b.id).sort();
};
const cloned = (name: string) => {
  const dir = path.join(work, name);
  execFileSync('git', ['clone', '-q', remote, dir]);
  return dir;
};

await c.check('a board GitHub took out since isn’t held by a folder that is behind, and a new one is', async () => {
  const behind = cloned('behind');
  assert.deepStrictEqual(await held(behind), ['gone', 'plan']);
  pushThere(boards => {
    fs.renameSync(path.join(boards, 'gone.json'), path.join(work, 'gone.json'));
    fs.copyFileSync(path.join(boards, 'plan.json'), path.join(boards, 'new.json'));
  });
  assert.deepStrictEqual(await held(behind), ['new', 'plan']);
});

await c.check('a board taken out before a clone was made and put back since is held', async () => {
  pushThere(boards => {
    const file = path.join(boards, '../project.json');
    fs.writeFileSync(
      file,
      JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), gone: { gone: 'notSynced' } }),
    );
  });
  const clone = cloned('clone');
  assert.deepStrictEqual(await held(clone), ['new', 'plan']);
  pushThere(boards => fs.copyFileSync(path.join(work, 'gone.json'), path.join(boards, 'gone.json')));
  assert.deepStrictEqual(await held(clone), ['gone', 'new', 'plan']);
});

await c.check(
  'boards a commit made while unlinked deleted are held, and ones the project took out aren’t',
  async () => {
    const code = cloned('code');
    fs.rmSync(path.join(code, 'fenmyr'), { recursive: true });
    run(code, 'add', '-A');
    run(code, 'commit', '-qm', 'code, in a terminal');
    assert.deepStrictEqual(await held(code), ['gone', 'new', 'plan']);
    assert.deepStrictEqual((await heldIn(code)).folders, ['f']);
    const linked = cloned('linked'),
      file = path.join(linked, 'fenmyr/project.json');
    fs.rmSync(path.join(linked, 'fenmyr/boards/new.json'));
    fs.writeFileSync(
      file,
      JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), gone: { new: 'notSynced' } }),
    );
    run(linked, 'commit', '-qam', 'taken out');
    assert.deepStrictEqual(await held(linked), ['gone', 'plan']);
  },
);

await c.check('a branch that follows none is still read against GitHub’s, and its boards wait for that', async () => {
  const loose = cloned('loose');
  run(loose, 'branch', '--unset-upstream');
  link(null);
  link(loose);
  await assert.rejects(refuseUnread(loose), REFUSED);
  const r = await incoming(loose);
  assert.strictEqual(r.kind === 'read' && r.commit, run(loose, 'rev-parse', 'origin/main'));
});

await c.check(
  'with no record, a board an older Fenmyr wrote is the same board, so GitHub’s change comes in',
  async () => {
    pushThere(boards => {
      const old = { id: 'old', v: BOARD_FORMAT - 1, name: 'Old', folder: 'f', cards: [], wires: [], tray: [] };
      fs.writeFileSync(path.join(boards, 'old.json'), JSON.stringify(old));
    });
    const older = cloned('older');
    link(null);
    fs.rmSync(P.repoReadFile);
    storage.save({ id: 'old', v: BOARD_FORMAT, name: 'Old', folder: 'f', cards: [], wires: [], tray: [] });
    link(older);
    pushThere(boards => {
      const file = path.join(boards, 'old.json');
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), name: 'Old, renamed' }));
    });
    run(older, 'fetch', '-q');
    const r = await incoming(older);
    assert.ok(r.kind === 'read' && r.boards.find(b => b.id === 'old')?.base, 'it has a version both had');
  },
);

c.done();
fs.rmSync(work, { recursive: true, force: true });
