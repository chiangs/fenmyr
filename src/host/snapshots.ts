// A prototype's folder saved before each change Myra makes, on a hidden git ref, and put back from it: the whole of it, all
// but some files, or a build's own version again. Files are stored and put back byte for byte.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FileDiff } from '../shared/build.ts';
import { HostError } from '../shared/hostError.ts';
import { runGit, unanswered } from './git.ts';
import { keepEndings } from './lineEndings.ts';
import { inRepo } from './prototypes.ts';

async function git(repo: string, args: string[], extraEnv: Record<string, string> = {}, input?: string) {
  const as = ['-c', 'user.name=Fenmyr', '-c', 'user.email=fenmyr@localhost'];
  const r = await runGit(repo, [...as, ...args], 30, extraEnv, input);
  if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || 'Git couldn’t save a snapshot.');
  return r.out.toString('utf8');
}

// The files a snapshot holds, from the repo's top. A git that fails or is stopped says nothing about them, and taking that
// for an empty snapshot would delete every file the prototype has.
async function heldBy(repo: string, commit: string, dir: string) {
  const r = await runGit(repo, ['ls-tree', '-r', '-z', '--name-only', commit, '--', dir]);
  if (unanswered(r)) throw new Error('Git couldn’t read the snapshot. Try again in a minute.');
  if (r.code !== 0) throw new Error('That version isn’t in this repo any more.');
  return new Set(r.out.toString('utf8').split('\0').filter(Boolean));
}

// git changes no line ending of its own accord, whatever the person's settings say
const AS_THEY_ARE = ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false'];

// The files git keeps in another form than the one on disk: through a filter (Git LFS, encryption), in another encoding or
// with $Id$ filled in. Putting one back turns git's form into the one on disk, so git's form is what a snapshot has to
// hold, and what a filter encrypts is never kept in plain text.
async function storedByGit(repo: string, files: readonly string[]) {
  if (!files.length) return new Set<string>();
  const asked = ['check-attr', '-z', '--stdin', 'filter', 'working-tree-encoding', 'ident'],
    said = (await git(repo, asked, {}, files.map(f => `${f}\0`).join(''))).split('\0'),
    kept = new Set<string>();
  // each answer is a path, an attribute and its value
  for (let i = 0; i + 2 < said.length; i += 3)
    if (!['unspecified', 'unset'].includes(said[i + 2] ?? '')) kept.add(said[i] ?? '');
  return kept;
}

// Each file's id in git, stored byte for byte.
async function store(repo: string, files: readonly string[]) {
  const ids = new Map<string, string>(),
    hash = ['hash-object', '-w', '--no-filters'],
    // git reads the names a line at a time and drops a carriage return at a line's end, as in the file macOS calls "Icon\r"
    oddly = (f: string) => /[\r\n]/.test(f),
    plain = files.filter(f => !oddly(f));
  if (plain.length) {
    const out = await git(repo, [...hash, '--stdin-paths'], {}, plain.map(f => `${f}\n`).join(''));
    for (const [i, id] of out.trim().split('\n').entries()) ids.set(plain[i] ?? '', id);
  }
  for (const f of files.filter(oddly)) ids.set(f, (await git(repo, [...hash, '--', f])).trim());
  return ids;
}

// The folder as it is now, as a git tree. It goes through an index of its own, so nothing the person has staged is
// touched. `add` says which files count, and gives some of them other line endings, as the repo's attributes ask; each
// is then stored again byte for byte, so what is put back is what was there.
async function stage(repo: string, dir: string) {
  const own = { GIT_INDEX_FILE: path.join(os.tmpdir(), `fenmyr-index-${randomUUID()}`) };
  try {
    await git(repo, [...AS_THEY_ARE, 'add', '-A', '--', dir], own);
    const files = (await git(repo, ['ls-files', '-s', '-z'], own)).split('\0').flatMap(line => {
      const m = /^(100\d{3}) [0-9a-f]+ 0\t([\s\S]+)$/.exec(line);
      return m?.[1] && m[2] ? [{ mode: m[1], file: m[2] }] : [];
    });
    const asGit = await storedByGit(
        repo,
        files.map(f => f.file),
      ),
      exact = files.filter(f => !asGit.has(f.file)),
      ids = await store(
        repo,
        exact.map(f => f.file),
      ),
      entries = exact.map(f => `${f.mode} ${ids.get(f.file)} 0\t${f.file}\0`).join('');
    if (entries) await git(repo, ['update-index', '-z', '--index-info'], own, entries);
    return (await git(repo, ['write-tree'], own)).trim();
  } finally {
    fs.rmSync(own.GIT_INDEX_FILE, { force: true });
  }
}

// Before every change Myra makes, the prototype's folder is saved on a hidden git ref, so the change can be undone.
export async function snapshot(root: string, dir: string) {
  const repo = await inRepo(root, dir);
  keepEndings(repo);
  const tree = await stage(repo, dir);
  const head = await runGit(repo, ['rev-parse', '--verify', '-q', 'HEAD']);
  const parent = head.code === 0 ? ['-p', head.out.toString('utf8').trim()] : [];
  const commit = (await git(repo, ['commit-tree', tree, ...parent, '-m', `Before Myra's change to ${dir}`])).trim();
  await git(repo, ['update-ref', `refs/fenmyr/snapshots/${path.basename(dir)}/${Date.now()}`, commit]);
  return commit;
}

// Every file in the folder that differs from a snapshot, with the lines it gained and lost. Without rename detection a
// renamed file is one removed and one added.
export async function filesSince(root: string, dir: string, commit: string): Promise<FileDiff[]> {
  const repo = await inRepo(root, dir),
    tree = await stage(repo, dir);
  const counted = async (...flags: string[]) => {
    const how = ['diff-tree', '-r', '--numstat', '--no-renames', ...flags, '-z', commit, tree, '--', dir];
    return (await git(repo, how)).split('\0').flatMap((entry): FileDiff[] => {
      const m = entry.match(/^(\d+|-)\t(\d+|-)\t([\s\S]+)$/);
      if (!m?.[1] || !m[2] || !m[3]?.startsWith(`${dir}/`)) return [];
      const file = m[3].slice(dir.length + 1);
      // git prints - for the counts of a file it takes for binary
      return m[1] === '-'
        ? [{ kind: 'binary', path: file }]
        : [{ kind: 'text', path: file, added: +m[1], removed: +m[2] }];
    });
  };
  // Without the lines whose only change is their ending, so one edit in a file with CRLF doesn't read as the whole file.
  // A file where nothing else changed isn't in that count, so it keeps the full one.
  const words = new Map((await counted('--ignore-cr-at-eol')).map(f => [f.path, f]));
  return (await counted()).map(f => words.get(f.path) ?? f);
}

const SNAPSHOT = /^[0-9a-f]{40,64}$/;

// The folder as a snapshot had it: files added since are removed, and the index is left alone. Only the files a
// snapshot would save now go back, so a file git ignores, such as a .env, is never touched, even one committed anyway.
export async function undo(root: string, dir: string, commit: string) {
  if (!SNAPSHOT.test(commit)) throw new HostError('bad-args', "That isn't a snapshot.");
  const repo = await inRepo(root, dir);
  const kept = await heldBy(repo, commit, dir);
  const seen = await git(repo, ['ls-tree', '-r', '-z', '--name-only', await stage(repo, dir), '--', dir]);
  for (const f of seen.split('\0').filter(Boolean)) if (!kept.has(f)) fs.rmSync(path.join(repo, f), { force: true });
  if (kept.size) {
    // overlay, because without it restore removes a file the index tracks and the snapshot lacks
    const r = await runGit(repo, [
      ...AS_THEY_ARE,
      'restore',
      `--source=${commit}`,
      '--worktree',
      '--overlay',
      '--',
      dir,
    ]);
    if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || 'Git couldn’t put the snapshot back.');
  }
  return true as const;
}

// Every file changed since a snapshot, except those in `keep`, put back as the snapshot had it: a file added since is
// removed, with the folders it leaves empty. Answers their paths inside the folder. One that can't go back fails the
// call and is named, so a change meant to be kept out never goes unsaid.
export async function putBackExcept(root: string, dir: string, commit: string, keep: readonly string[]) {
  if (!SNAPSHOT.test(commit)) throw new HostError('bad-args', "That isn't a snapshot.");
  const repo = await inRepo(root, dir),
    base = path.join(repo, dir),
    others = (await filesSince(root, dir, commit)).map(f => f.path).filter(p => !keep.includes(p));
  if (!others.length) return [];
  const had = await heldBy(repo, commit, dir);
  const cannot = (p: string) => new HostError('failed', `${p} couldn’t be put back.`);
  // the added files first, so one that stands where the snapshot had a folder is gone before what the folder held returns
  for (const p of others.filter(p => !had.has(`${dir}/${p}`))) {
    try {
      fs.rmSync(path.join(base, p), { force: true });
      for (let up = path.dirname(path.join(base, p)); up !== base && !fs.readdirSync(up).length; up = path.dirname(up))
        fs.rmdirSync(up);
    } catch {
      throw cannot(p);
    }
  }
  const back = others.filter(p => had.has(`${dir}/${p}`));
  if (back.length) {
    // literal, so a file named with * or [ is that file
    const r = await runGit(repo, [
      ...AS_THEY_ARE,
      '--literal-pathspecs',
      'restore',
      `--source=${commit}`,
      '--worktree',
      '--',
      ...back.map(p => `${dir}/${p}`),
    ]);
    if (r.code !== 0) throw cannot(back.join(', '));
  }
  return others;
}

// The files in `names` that a snapshot holds, as it had them, over what stands in their place now: a build's own version
// of its files, brought back after Fenmyr put parts of them back.
export async function keepBuild(root: string, dir: string, commit: string, names: readonly string[]) {
  if (!SNAPSHOT.test(commit)) throw new HostError('bad-args', "That isn't a snapshot.");
  const repo = await inRepo(root, dir);
  const had = await heldBy(repo, commit, dir);
  const back = names.map(n => `${dir}/${n}`).filter(p => had.has(p));
  if (!back.length) throw new Error('That version isn’t in this repo any more.');
  const r = await runGit(repo, [
    ...AS_THEY_ARE,
    '--literal-pathspecs',
    'restore',
    `--source=${commit}`,
    '--worktree',
    '--',
    ...back,
  ]);
  if (r.code !== 0) throw new Error(r.err.toString('utf8').trim() || 'Git couldn’t put the build back.');
  return true as const;
}
