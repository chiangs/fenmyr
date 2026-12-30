// When the first read after a link is owed, and what it holds back (#1373), on real git with no window. A repo with no
// commit owes none. While one is owed, the project's boards are neither committed nor pushed. A read that finds only this
// computer's own push records it, and a board taken out here while the folder was away isn't brought back when the
// folder is chosen where it is now.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

await c.check('while a read is owed, boards are refused; once it is made, they aren’t', async () => {
  await assert.rejects(refuseUnread(first), REFUSED);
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

c.done();
fs.rmSync(work, { recursive: true, force: true });
