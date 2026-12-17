// A picture over the repo's limit (#518, 25 MB, src/shared/repos.ts) never goes into a linked project's repo: at the host
// move a picture of exactly the limit goes in and one byte more stays in Fenmyr's folder, with a note in the repo in its
// place. One the repo already has goes back out, at a save or at the sweep. The note goes when no repo board names the
// picture. On a computer that lacks the picture, the note says why. The commit question learns which pictures stay
// behind and which boards no commit has held, and a board leaving Fenmyr's folder for a repo is kept for 30 days first.
// The host's own files on temp folders and real git, no window; the big files are made here and removed after.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO_PICTURE_MAX } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-limit-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
for (const [k, v] of Object.entries({ NAME: 'Test', EMAIL: 'test@example.com' })) {
  process.env[`GIT_AUTHOR_${k}`] = v;
  process.env[`GIT_COMMITTER_${k}`] = v;
}
const storage = await import('../src/host/storage.ts');
const { pictureGone } = await import('../src/host/bigPictures.ts');
const { commitNotes } = await import('../src/host/commitNotes.ts');
const { sweepRepoMedia } = await import('../src/host/repoCopies.ts');
const { originalsLeft } = await import('../src/host/oldPictures.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo');
const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });

const library = (linked: boolean) =>
  storage.saveFolders({
    projects: [{ id: 'p', name: 'P', ...(linked ? { repo: { path: repo } } : {}) }],
    folders: [
      { id: 'f', name: 'F', project: 'p' },
      { id: 'ns', name: 'Not synced', project: 'p', kind: 'notSynced' },
    ],
    order: {},
  });
const here = (name: string) => path.join(P.mediaDir, name);
const there = (name: string) => path.join(repo, 'fenmyr', 'media', name);
const note = (name: string) => there(`${name}.too-big`);
const has = (file: string) => fs.existsSync(file);
// a file of that many bytes, made sparse so it costs no time to write
const sized = (file: string, bytes: number) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.closeSync(fs.openSync(file, 'w'));
  fs.truncateSync(file, bytes);
};
const card = (id: string, name: string) => ({
  id,
  type: 'image',
  x: 0,
  y: 0,
  w: 10,
  h: 10,
  src: `fenmyrmedia://media/${name}`,
});
const board = (id: string, folder: string, names: string[]) => ({
  id,
  v: 12,
  name: id,
  folder,
  cards: names.map((n, i) => card(`c${i}`, n)),
  wires: [],
});

const c = checks();

await c.check('a board leaving Fenmyr’s folder for the repo the first time is kept as it was', () => {
  library(false);
  sized(here('under.png'), REPO_PICTURE_MAX - 1);
  sized(here('at.png'), REPO_PICTURE_MAX);
  sized(here('over.png'), REPO_PICTURE_MAX + 1);
  storage.save(board('plan', 'f', ['under.png', 'at.png', 'over.png']));
  assert.ok(has(path.join(P.boardsDir, 'plan.json')), 'in Fenmyr’s folder while the project has no repo');
  library(true);
  assert.ok(has(path.join(repo, 'fenmyr', 'boards', 'plan.json')), 'in the repo once it has one');
  const kept = originalsLeft().filter(f => path.basename(f).startsWith('plan.'));
  assert.strictEqual(kept.length, 1, 'kept once in originals/');
});

await c.check('25 MB less a byte and exactly 25 MB go in the repo; a byte more stays here, with a note there', () => {
  assert.deepStrictEqual([has(there('under.png')), has(here('under.png'))], [true, false], 'under the limit: moved');
  assert.deepStrictEqual([has(there('at.png')), has(here('at.png'))], [true, false], 'at the limit: moved');
  assert.deepStrictEqual([has(there('over.png')), has(here('over.png'))], [false, true], 'over the limit: stays');
  assert.ok(has(note('over.png')), 'the repo holds a note in its place');
  assert.ok(!has(note('under.png')) && !has(note('at.png')), 'and none for the others');
  storage.save(board('plan', 'f', ['under.png', 'at.png', 'over.png', 'over.png']));
  assert.ok(!has(there('over.png')) && has(here('over.png')), 'a later save leaves it where it is');
});

await c.check('a picture over the limit that the repo already has goes back to Fenmyr’s folder', () => {
  // as a build before the limit left one
  sized(there('old.png'), REPO_PICTURE_MAX + 1);
  storage.save(board('plan', 'f', ['under.png', 'at.png', 'over.png', 'old.png']));
  assert.deepStrictEqual([has(there('old.png')), has(here('old.png')), has(note('old.png'))], [false, true, true]);
  sized(there('older.png'), REPO_PICTURE_MAX + 1);
  storage.save(board('other', 'f', ['older.png']));
  fs.renameSync(here('older.png'), there('older.png'));
  fs.rmSync(note('older.png'));
  sweepRepoMedia(repo);
  assert.deepStrictEqual(
    [has(there('older.png')), has(here('older.png')), has(note('older.png'))],
    [false, true, true],
    'and so does the sweep, with no save',
  );
});

await c.check('the note stays while a repo board names the picture, and goes after', () => {
  sweepRepoMedia(repo);
  assert.ok(has(note('over.png')), 'kept while named');
  storage.save(board('plan', 'ns', ['under.png', 'at.png', 'over.png', 'old.png']));
  assert.ok(!has(note('over.png')) && !has(note('old.png')), 'gone with the board into Not synced');
  assert.ok(has(here('over.png')), 'and the picture is still here');
  storage.save(board('plan', 'f', ['under.png', 'at.png', 'over.png', 'old.png']));
  assert.ok(has(note('over.png')), 'back with the board');
});

await c.check('the commit question learns what stays behind and which boards no commit has held', async () => {
  const before = await commitNotes(repo);
  assert.deepStrictEqual(before.firstTime.sort(), ['other', 'plan']);
  assert.deepStrictEqual(before.tooBig.map(p => [p.name, p.boards]).sort(), [
    ['old.png', ['plan']],
    ['older.png', ['other']],
    ['over.png', ['plan']],
  ]);
  git('add', '-A');
  git('commit', '-qm', 'boards');
  const files = git('ls-files').split('\n');
  assert.ok(!files.includes('fenmyr/media/over.png'), 'the picture over the limit isn’t committed');
  assert.ok(files.includes('fenmyr/media/over.png.too-big'), 'its note is');
  assert.ok(files.includes('fenmyr/media/at.png'), 'the one at the limit is');
  assert.deepStrictEqual((await commitNotes(repo)).firstTime, [], 'committed, no board is new');
  storage.save(board('third', 'f', []));
  assert.deepStrictEqual((await commitNotes(repo)).firstTime, ['third']);
  storage.save(board('plan', 'ns', ['under.png', 'at.png', 'over.png', 'old.png']));
  storage.save(board('plan', 'f', ['under.png', 'at.png', 'over.png', 'old.png']));
  assert.ok(!(await commitNotes(repo)).firstTime.includes('plan'), 'a board committed before is never new again');
  assert.deepStrictEqual(await commitNotes(path.join(work, 'elsewhere')), { tooBig: [], firstTime: [] });
});

await c.check('a computer without the picture learns it was too big for the repo', () => {
  assert.deepStrictEqual(pictureGone('over.png'), { kind: 'unknown' }, 'this computer has it');
  fs.renameSync(here('over.png'), path.join(work, 'over.png'));
  assert.deepStrictEqual(pictureGone('over.png'), { kind: 'tooBig' }, 'the other computer lacks it');
  assert.deepStrictEqual(
    pictureGone('nowhere.png'),
    { kind: 'unknown' },
    'one with no note is missing for no known reason',
  );
  fs.renameSync(path.join(work, 'over.png'), here('over.png'));
});

await c.check('a board’s original is kept 30 days', () => {
  const kept = originalsLeft().find(f => path.basename(f).startsWith('plan.'));
  assert.ok(kept);
  const aged = (days: number) => {
    const t = new Date(Date.now() - days * 86400 * 1000);
    fs.utimesSync(kept, t, t);
  };
  aged(29);
  assert.ok(originalsLeft().includes(kept), 'kept at 29 days');
  aged(31);
  assert.ok(!originalsLeft().includes(kept) && !has(kept), 'gone at 31');
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
