// A repo already on GitHub as a linked folder's origin. GitHub's copy is fetched into a folder of its own first and looked
// at there, so a repo that can't be joined leaves the linked folder exactly as it was, down to its .git.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GhUse } from '../shared/ops.ts';
import { BOARD_HOME, GH_OWNER, PROTOTYPES, REPO_NAME } from '../shared/repos.ts';
import { scrub } from './callLog.ts';
import { asCredential, type Credential, runGit, status } from './git.ts';
import { log } from './log.ts';

/** GitHub's https address for a repo, which Push reaches with gh's sign-in whatever the person's SSH setup is. */
export const httpsOf = (owner: string, name: string) => `https://github.com/${owner}/${name}.git`;

const said = (r: { out: Buffer; err: Buffer }) => `${r.err.toString('utf8')}\n${r.out.toString('utf8')}`.trim();

// The repo's origin, made or moved, as createRepo and useRepo both leave it.
export async function setOrigin(dir: string, url: string) {
  const set = await runGit(dir, ['remote', 'set-url', 'origin', url]);
  if (set.code !== 0) await runGit(dir, ['remote', 'add', 'origin', url]);
}

type Head = { kind: 'empty' } | { kind: 'branch'; branch: string; commit: string } | { kind: 'unknown' };

/** What GitHub's copy holds, read without changing anything here: nothing yet, or its default branch and that branch's
 *  newest commit. unknown: GitHub didn't answer, or it has commits on no default branch. */
export async function remoteHead(url: string, credential: Credential): Promise<Head> {
  const as = asCredential(credential),
    r = await runGit(os.tmpdir(), [...as.flags, 'ls-remote', '--symref', url], 60, as.env);
  if (r.code !== 0) {
    log('github-unread', { step: 'ls-remote', said: scrub(said(r)) });
    return { kind: 'unknown' };
  }
  const lines = r.out.toString('utf8').split('\n'),
    refs = new Map(lines.flatMap(l => (/^[0-9a-f]{40,64}\t/.test(l) ? [[l.split('\t')[1], l.split('\t')[0]]] : []))),
    branch = lines.map(l => l.match(/^ref: refs\/heads\/(\S+)\tHEAD$/)?.[1]).find(b => b !== undefined),
    commit = branch ? refs.get(`refs/heads/${branch}`) : undefined;
  if (!refs.size) return { kind: 'empty' };
  return branch && commit ? { kind: 'branch', branch, commit } : { kind: 'unknown' };
}

// what is at a path in the folder, a link counted as a file whatever it points at
const at = (p: string) => {
  try {
    return fs.lstatSync(p).isDirectory() ? 'folder' : 'file';
  } catch {
    return 'nothing';
  }
};
// the folders on the way to a path, the outermost first
const foldersOf = (f: string) =>
  f
    .split('/')
    .slice(0, -1)
    .map((_, i, parts) => parts.slice(0, i + 1).join('/'));

// GitHub's files that would land where the folder has something: a file at the same path, tracked, untracked or ignored,
// or a file where the other has a folder on the way to it.
async function clashes(root: string, theirs: string[]) {
  const listed = await runGit(root, ['ls-files', '-z']);
  if (listed.code !== 0) throw new Error('Git couldn’t read this repo.');
  const tracked = new Set(listed.out.toString('utf8').split('\0').filter(Boolean)),
    trackedFolders = new Set([...tracked].flatMap(foldersOf));
  return theirs.filter(
    f =>
      tracked.has(f) ||
      trackedFolders.has(f) ||
      at(path.join(root, f)) !== 'nothing' ||
      foldersOf(f).some(d => tracked.has(d) || at(path.join(root, d)) === 'file'),
  );
}

const failed = (step: string, r: { out: Buffer; err: Buffer }, words: string) => {
  log('github-use-failed', { step, said: scrub(said(r)) });
  return new Error(words);
};

/** Makes GitHub's `owner/name` the origin of the repo at `dir`, reached as the credential's account. An empty one becomes
 *  origin at once, and the next push fills it. One with commits is joined to this folder's history (or checked out, when
 *  the folder has no commit yet) when none of its files would land on the folder's and it holds no Fenmyr project;
 *  otherwise nothing here changes and the answer says why. */
export async function useRepo(dir: string, owner: string, name: string, credential: Credential): Promise<GhUse> {
  if (!GH_OWNER.test(owner) || !REPO_NAME.test(name)) throw new Error("That isn't a repo on GitHub.");
  const s = await status(dir);
  if (s.kind !== 'repo') throw new Error('Make this folder a git repo first.');
  const url = httpsOf(owner, name),
    head = await remoteHead(url, credential);
  if (head.kind === 'unknown') throw new Error('GitHub didn’t send the repo. Try again in a minute.');
  if (head.kind === 'empty') {
    await setOrigin(s.root, url);
    return { kind: 'used', owner, name };
  }
  if (s.head && !s.branch) throw new Error('Check out a branch in this folder first, then try again.');
  const aside = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-use-'));
  try {
    const as = asCredential(credential),
      ref = `refs/heads/${head.branch}`;
    await runGit(aside, ['init', '-q', '--bare']);
    const got = await runGit(aside, [...as.flags, 'fetch', '-q', url, `+${ref}:${ref}`], 600, as.env);
    if (got.code !== 0) throw failed('fetch', got, 'GitHub didn’t send the repo. Try again in a minute.');
    const tree = await runGit(aside, ['ls-tree', '-r', '-z', '--name-only', head.commit]);
    if (tree.code !== 0) throw failed('ls-tree', tree, 'Git couldn’t read the repo GitHub sent.');
    const theirs = tree.out.toString('utf8').split('\0').filter(Boolean);
    const fenmyrs = [PROTOTYPES, BOARD_HOME.top];
    if (theirs.some(f => fenmyrs.includes(f.split('/')[0] ?? ''))) return { kind: 'project' };
    const both = await clashes(s.root, theirs);
    if (both.length) return { kind: 'clash', files: both.slice(0, 3), count: both.length };
    if (s.head && (await runGit(s.root, ['diff', '--cached', '--quiet'])).code !== 0) return { kind: 'staged' };
    await join(s.root, aside, head.branch, s.head ? null : (s.branch ?? head.branch), `${owner}/${name}`);
  } finally {
    fs.rmSync(aside, { recursive: true, force: true });
  }
  await setOrigin(s.root, url);
  const local = (await runGit(s.root, ['branch', '--show-current'])).out.toString('utf8').trim();
  if (local === head.branch) await runGit(s.root, ['branch', '-q', `--set-upstream-to=origin/${head.branch}`]);
  return { kind: 'used', owner, name };
}

// GitHub's branch, fetched from the folder it was looked at in, merged into this one. unborn: the branch this folder
// would start, renamed to GitHub's so the first push lands on it; null when the folder has commits. A merge that fails
// puts back what it changed.
async function join(root: string, aside: string, branch: string, unborn: string | null, where: string) {
  const ref = `refs/remotes/origin/${branch}`,
    before = (await runGit(root, ['rev-parse', '--verify', '-q', ref])).out.toString('utf8').trim();
  const got = await runGit(root, ['fetch', '-q', aside, `+refs/heads/${branch}:${ref}`]);
  if (got.code !== 0) throw failed('fetch-here', got, 'Git couldn’t copy the repo into this folder.');
  if (unborn !== null && unborn !== branch) await runGit(root, ['symbolic-ref', 'HEAD', `refs/heads/${branch}`]);
  const merged = await runGit(
    root,
    ['merge', '-q', '--allow-unrelated-histories', '--no-edit', '-m', `Join ${where} from GitHub`, ref],
    120,
  );
  if (merged.code === 0) return;
  if ((await runGit(root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).code === 0)
    await runGit(root, ['merge', '--abort']);
  if (unborn !== null && unborn !== branch) await runGit(root, ['symbolic-ref', 'HEAD', `refs/heads/${unborn}`]);
  await runGit(root, before ? ['update-ref', ref, before] : ['update-ref', '-d', ref]);
  throw failed('merge', merged, 'Git couldn’t join the two histories, so this folder is as it was.');
}
