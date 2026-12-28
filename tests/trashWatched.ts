// Deleting a linked project while Fenmyr watches its boards: Windows won't move a folder one inside of which is watched,
// so the watch is let go first, and taken up again when the folder couldn't go. A rename stands in for the trash. A trash
// that refuses is asked again on Windows, where a program may hold the folder for a moment, and once everywhere else.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';

const work = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-trash-watched-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
const storage = await import('../src/host/storage.ts');
const { unwatch, watchBoards } = await import('../src/host/boardWatch.ts');
const { trashProject } = await import('../src/host/projectTrash.ts');
const { trashWith } = await import('../src/host/trash.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo'),
  trash = path.join(work, 'trash'),
  file = path.join(repo, 'fenmyr', 'boards', 'plan.json');
for (const d of [P.boardsDir, P.templatesDir, P.mediaDir, trash]) fs.mkdirSync(d, { recursive: true });
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
storage.saveFolders({
  projects: [{ id: 'p', name: 'P', repo: { path: repo, made: true } }],
  folders: [{ id: 'f', name: 'F', project: 'p' }],
  order: {},
});
storage.save({ id: 'plan', v: 12, name: 'Plan', folder: 'f', cards: [], wires: [] });
storage.settle();
let heard = 0;
watchBoards(() => heard++);

const c = checks();
await c.check('a project that can’t go to the trash is still there, and still watched', async () => {
  await assert.rejects(
    trashProject(repo, 'p', () => Promise.reject(new Error('no trash here'))),
    /couldn’t be moved to the trash/,
  );
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Plan', 'Changed in a terminal'));
  await eventually(() => heard > 0, true, { label: 'a change from outside is heard' });
});
await c.check('a watched project’s folder goes to the trash', async () => {
  const gone = await trashProject(repo, 'p', async at => fs.renameSync(at, path.join(trash, path.basename(at))));
  assert.deepStrictEqual(gone, { kind: 'trashed', folder: true });
  assert.ok(!fs.existsSync(repo));
  assert.ok(fs.existsSync(path.join(trash, 'repo', 'fenmyr', 'boards', 'plan.json')));
});
/** Asks a trash that refuses `times` times, and says how it went. */
async function refusing(platform: NodeJS.Platform, times: number) {
  let calls = 0,
    waited = 0;
  const move = async () => {
    if (++calls <= times) throw new Error('held');
  };
  const wait = async (ms: number) => {
    waited += ms;
  };
  const threw = await trashWith(
    move,
    platform,
    wait,
  )(path.join(work, 'x')).then(
    () => null,
    (e: unknown) => (e instanceof Error ? e.message : e),
  );
  return { calls, waited, threw };
}
await c.check('Windows asks the trash again while a folder is held, and gives up after about two seconds', async () => {
  assert.deepStrictEqual(await refusing('win32', 2), { calls: 3, waited: 500, threw: null });
  assert.deepStrictEqual(await refusing('win32', Infinity), { calls: 8, waited: 1750, threw: 'held' });
});
await c.check('Linux and the Mac ask it once', async () => {
  for (const platform of ['linux', 'darwin'] as const)
    assert.deepStrictEqual(await refusing(platform, 1), { calls: 1, waited: 0, threw: 'held' });
});
c.done();
// a folder taken away while it is watched keeps Node from ending on Windows
unwatch(work);
fs.rmSync(work, { recursive: true, force: true });
