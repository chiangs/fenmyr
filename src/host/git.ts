// Git for linked projects: what a folder is to git, making it a repo, and who commits. Every call names its folder
// with -C, so a repo inside another repo is never mistaken for its parent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import type { GitChange, GitIdentity, GitSetup, GitStatus } from '../shared/ops.ts';
import { ASSETS, BOARD_HOME, type CommitScope, PROTOTYPES, SHARED } from '../shared/repos.ts';
import { realFolder } from './inside.ts';
import { ATTRIBUTES } from './protoStarter.ts';
import { type RunResult, run } from './util.ts';

// A repo's own settings can make status run a program (core.fsmonitor). Linking a folder must never run its code.
// --no-optional-locks: reading status never takes git's index lock, so a git the person runs at the same time doesn't
// fail with "index.lock exists".
const SAFE = ['--no-optional-locks', '-c', 'core.fsmonitor=false'];
// a prototype's files can be deeper than the 260 letters git for Windows stops at by itself
const DEEP = process.platform === 'win32' ? ['-c', 'core.longpaths=true'] : [];

// The only way the host runs git, so no caller can leave the safe flags off.
export function runGit(
  dir: string,
  args: string[],
  timeout = 30,
  extraEnv: Record<string, string> = {},
  input?: string,
): Promise<RunResult> {
  return run('git', [...SAFE, ...DEEP, '-C', dir, ...args], timeout, extraEnv, undefined, input);
}

async function git(dir: string, args: string[]) {
  const r = await runGit(dir, args);
  return { code: r.code, out: r.out.toString('utf8'), err: r.err.toString('utf8').trim().split('\n')[0] ?? '' };
}

function folder(dir: string) {
  if (!path.isAbsolute(dir)) throw new Error('Choose the folder by its full path.');
  return path.resolve(dir);
}

const CHANGE: Record<string, GitChange['change']> = { A: 'added', D: 'deleted' };

// `git status --porcelain=v2 --branch -z`: header lines start with #, and a rename's old path is its own record
function readStatus(out: string) {
  const s: { branch: string | null; head: string | null; upstream: string | null; ahead: number; behind: number } = {
    branch: null,
    head: null,
    upstream: null,
    ahead: 0,
    behind: 0,
  };
  const changed: GitChange[] = [];
  const records = out.split('\0');
  for (let i = 0; i < records.length; i++) {
    const rec = records[i] ?? '',
      f = rec.split(' ');
    if (rec.startsWith('# branch.head ')) s.branch = f[2] === '(detached)' ? null : (f[2] ?? null);
    else if (rec.startsWith('# branch.oid ')) s.head = f[2] && f[2] !== '(initial)' ? f[2] : null;
    else if (rec.startsWith('# branch.upstream ')) s.upstream = f[2] ?? null;
    else if (rec.startsWith('# branch.ab ')) {
      s.ahead = Math.abs(Number(f[2]) || 0);
      s.behind = Math.abs(Number(f[3]) || 0);
    } else if (rec.startsWith('? ')) changed.push({ path: rec.slice(2), change: 'untracked' });
    else if (rec.startsWith('u ')) changed.push({ path: f.slice(10).join(' '), change: 'conflict' });
    else if (rec.startsWith('1 ') || rec.startsWith('2 ')) {
      const xy = f[1] ?? '',
        renamed = rec.startsWith('2 ');
      const key = [...xy].find(c => c in CHANGE);
      changed.push({
        path: f.slice(renamed ? 9 : 8).join(' '),
        change: renamed ? 'renamed' : (CHANGE[key ?? ''] ?? 'modified'),
      });
      if (renamed) i++;
    }
  }
  return { ...s, changed };
}

// a remote's address can hold a password or token; the page only needs where it points
const readRemotes = (out: string) =>
  out
    .split('\n')
    .map(l => l.match(/^(\S+)\t(\S+) \(fetch\)$/))
    .filter(m => m !== null)
    .map(m => ({ name: m[1] ?? '', url: (m[2] ?? '').replace(/^([a-z+]+:\/\/)[^@/]+@/i, '$1') }));

// the lookups now running, by folder
const looking = new Map<string, Promise<string | null>>();
// The repo a folder belongs to, or null, for checks made on every file a prototype reads. Reads that arrive together share
// one git call; nothing is kept once it has answered, so a repo moved or removed since is noticed by the next.
export async function topLevel(asked: string) {
  const dir = folder(asked);
  let top = looking.get(dir);
  if (!top) {
    top = git(dir, ['rev-parse', '--show-toplevel'])
      .then(r => (r.code === 0 ? path.resolve(r.out.trim()) : null))
      .finally(() => looking.delete(dir));
    looking.set(dir, top);
  }
  return top;
}

export async function status(asked: string): Promise<GitStatus> {
  const dir = folder(asked);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return { kind: 'missing' };
  const top = await git(dir, ['rev-parse', '--show-toplevel']);
  if (top.code === -1) return { kind: 'noGit' };
  if (top.code !== 0) {
    if (/not a git repository/i.test(top.err)) return { kind: 'folder' };
    throw new Error(top.err || "Git couldn't read this folder.");
  }
  const root = path.resolve(top.out.trim());
  const [st, remotes, name, email] = await Promise.all([
    // every untracked file, not just its folder: a new prototype is prototypes/<slug>/..., never only prototypes/
    git(root, ['status', '--porcelain=v2', '--branch', '--untracked-files=all', '-z']),
    git(root, ['remote', '-v']),
    git(root, ['config', 'user.name']),
    git(root, ['config', 'user.email']),
  ]);
  if (st.code !== 0) throw new Error(st.err || "Git couldn't read this repo.");
  return {
    kind: 'repo',
    root,
    ...readStatus(st.out),
    remotes: readRemotes(remotes.out),
    identity: { name: name.out.trim(), email: email.out.trim() },
  };
}

function whyNotInit(s: GitStatus, dir: string): string | null {
  switch (s.kind) {
    case 'folder':
      return null;
    case 'missing':
      return "That folder isn't there any more.";
    case 'noGit':
      return "Git isn't installed on this computer yet.";
    case 'repo':
      return realFolder(s.root) === realFolder(dir)
        ? 'This folder is already a git repo.'
        : `This folder is inside the git repo at ${s.root}.`;
    default: {
      const unhandled: never = s;
      return unhandled;
    }
  }
}

export async function init(asked: string): Promise<GitStatus> {
  const dir = folder(asked);
  const why = whyNotInit(await status(dir), dir);
  if (why) throw new Error(why);
  const r = await git(dir, ['init', '--initial-branch=main']);
  if (r.code !== 0) throw new Error(r.err || "Git couldn't make this folder a repo.");
  return status(dir);
}

function checkIdentity(name: string, email: string) {
  const n = name.trim(),
    e = email.trim();
  if (!n || /[\r\n]/.test(n)) throw new Error('Type the name to put on your saves.');
  if (!/^[^\s@]+@[^\s@]+$/.test(e)) throw new Error('Type an email address, like you@example.com.');
  return [
    ['user.name', n],
    ['user.email', e],
  ] as const;
}

export async function setIdentity(asked: string, name: string, email: string, everywhere: boolean) {
  const dir = folder(asked),
    pairs = checkIdentity(name, email);
  const s = await status(dir);
  if (s.kind !== 'repo') throw new Error('Make this folder a git repo first.');
  const scope = everywhere ? ['--global'] : [];
  for (const [key, value] of pairs) {
    const r = await git(s.root, ['config', ...scope, key, value]);
    if (r.code !== 0) throw new Error(r.err || "Git couldn't save your name and email.");
  }
  return status(dir);
}

// What setup needs to know, from the settings that apply to every repo on this computer.
export async function setup(): Promise<GitSetup> {
  const home = os.homedir();
  const [version, name, email, helper] = await Promise.all([
    git(home, ['--version']),
    git(home, ['config', '--global', 'user.name']),
    git(home, ['config', '--global', 'user.email']),
    git(home, ['config', '--global', '--get-all', 'credential.https://github.com.helper']),
  ]);
  return {
    git: version.code === 0,
    identity: { name: name.out.trim(), email: email.out.trim() },
    ghForGit: /\bgh(\.exe)?['"]? auth git-credential/.test(helper.out),
  };
}

export async function setGlobalIdentity(name: string, email: string): Promise<GitIdentity> {
  for (const [key, value] of checkIdentity(name, email)) {
    const r = await git(os.homedir(), ['config', '--global', key, value]);
    if (r.code !== 0) throw new Error(r.err || "Git couldn't save your name and email.");
  }
  return (await setup()).identity;
}

// git ends a failure with a summary ("failed to push some refs"); the line that says why comes first
const firstLine = (err: string) => {
  const lines = err
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  return (lines.find(l => /^(error|fatal):/.test(l)) ?? lines[0] ?? '').replace(/^(error|fatal):\s*/, '');
};

const plain = (err: string) =>
  /author identity unknown|tell me who you are/i.test(err)
    ? 'Git doesn’t know who is committing. Add your name and email in Settings → Connections → Git and GitHub.'
    : /conflict/i.test(err)
      ? 'Git found changes that clash with these. Pull first, then sort out the files it lists.'
      : /rejected|non-fast-forward|fetch first/i.test(err)
        ? 'GitHub has commits this computer doesn’t have yet. Pull first, then push again.'
        : /authentication|could not read username|permission denied|403/i.test(err)
          ? 'GitHub didn’t accept the sign-in. Sign in again in Settings → Connections → Git and GitHub.'
          : /src refspec .* does not match/i.test(err)
            ? 'There’s nothing to push yet. Commit this prototype first, then push.'
            : firstLine(err) || 'Git couldn’t do that.';

// The files every prototype shares (package.json, myra.md…) sit beside the prototypes' folders. A prototype's code
// needs them, so they go into its commits too.
const sharedFiles = (root: string) => {
  try {
    return fs
      .readdirSync(path.join(root, PROTOTYPES), { withFileTypes: true })
      .filter(e => e.isFile())
      .map(e => `${PROTOTYPES}/${e.name}`);
  } catch {
    return [];
  }
};

// The paths a commit names to git. A prototype whose folder is gone is its removal and takes nothing else. Assets,
// prototypes/ and fenmyr/ are named only when something in them changed, since git fails on a path it has nothing for.
function pathsOf(scope: CommitScope, s: Extract<GitStatus, { kind: 'repo' }>) {
  const changedIn = (folder: string) => (s.changed.some(c => c.path.startsWith(`${folder}/`)) ? [folder] : []);
  switch (scope.kind) {
    case 'prototype':
      return fs.existsSync(path.join(s.root, scope.dir))
        ? [scope.dir, ...sharedFiles(s.root), ...changedIn(ASSETS)]
        : [scope.dir];
    case 'project':
      return [...changedIn(PROTOTYPES), ...changedIn(BOARD_HOME.top)];
    default: {
      const unhandled: never = scope;
      return unhandled;
    }
  }
}

const NOTHING_NEW = 'There’s nothing new to commit.';

// Commits what the scope takes and nothing else: anything else the person has staged stays staged and out of this commit.
export async function commit(root: string, scope: CommitScope, message: string) {
  const s = await status(root);
  if (s.kind !== 'repo') throw new Error("This project's repo isn't there any more.");
  const m = message.trim();
  if (!m) throw new Error('Write a few words about what changed.');
  // a repo that ignores dotfiles ignores some of the shared files, and git refuses to add one named to it
  const shared = sharedFiles(s.root),
    asked = shared.length
      ? (await git(s.root, ['-c', 'core.quotePath=false', 'check-ignore', '--', ...shared])).out
      : '',
    ignored = new Set(asked.split('\n')),
    paths = pathsOf(scope, s).filter(p => !ignored.has(p));
  if (!paths.length) throw new Error(NOTHING_NEW);
  const add = await git(s.root, ['add', '-A', '--', ...paths]);
  if (add.code !== 0) throw new Error(plain(add.err));
  const r = await git(s.root, ['commit', '-q', '-m', m, '--only', '--', ...paths]);
  if (r.code !== 0)
    // with untracked files elsewhere, such as boards waiting in fenmyr/, git says nothing was added rather than nothing to commit
    throw new Error(
      /nothing (to commit|added to commit)|no changes added/i.test(r.err + r.out) ? NOTHING_NEW : plain(r.err),
    );
  return status(s.root);
}

export type Credential = { gh: string; env: Record<string, string> } | null;

// Git runs a helper that starts with ! through its own shell, on Windows too, where a bare \ would be eaten and a space
// would end the program's name. In single quotes nothing is read but the closing one.
const forShell = (file: string) =>
  `'${(process.platform === 'win32' ? file.replaceAll('\\', '/') : file).replaceAll("'", "'\\''")}'`;

/** What git needs to reach GitHub as the credential's account, through gh's sign-in, and never to ask a person. */
export const asCredential = (credential: Credential) => ({
  flags: credential
    ? ['-c', 'credential.helper=', '-c', `credential.helper=!${forShell(credential.gh)} auth git-credential`]
    : [],
  env: { ...credential?.env, GIT_TERMINAL_PROMPT: '0' },
});

// Pushes the branch to origin. With a GitHub account named, gh's sign-in for it does the authenticating.
export async function push(root: string, credential: Credential) {
  const s = await status(root);
  if (s.kind !== 'repo' || !s.branch) throw new Error('There’s no branch to push.');
  if (!s.head) throw new Error('There’s nothing to push yet. Commit this prototype first, then push.');
  if (!s.remotes.some(x => x.name === 'origin'))
    throw new Error('This repo has no GitHub copy yet. Put it on GitHub first.');
  const as = asCredential(credential);
  const r = await runGit(s.root, [...as.flags, 'push', '-u', 'origin', s.branch], 120, as.env);
  if (r.code !== 0) throw new Error(plain(r.err.toString('utf8').trim()));
  return status(s.root);
}

const remote = async (root: string, credential: Credential, args: string[], timeout = 120) => {
  const as = asCredential(credential);
  const r = await runGit(root, [...as.flags, ...args], timeout, as.env);
  return { code: r.code, out: r.out.toString('utf8'), err: r.err.toString('utf8').trim() };
};

// What GitHub has that this computer doesn't. It only reads, so it runs without asking.
export async function fetchOrigin(root: string, credential: Credential) {
  const s = await status(root);
  if (s.kind !== 'repo' || !s.remotes.some(x => x.name === 'origin')) return s;
  await remote(s.root, credential, ['fetch', '--quiet', 'origin'], 60);
  return status(s.root);
}

// Two computers can each write prototypes/.gitattributes before either pushes it, and git won't bring in a file over one
// it doesn't track. Ours goes first when GitHub has one, unless a person has changed it, and is back when `run` didn't
// bring GitHub's in.
async function makeWay<T>(root: string, run: () => Promise<T>): Promise<T> {
  const ours = path.join(root, SHARED.attributes),
    had = fs.existsSync(ours) ? fs.readFileSync(ours, 'utf8') : '';
  if (
    had.replaceAll('\r\n', '\n') !== ATTRIBUTES ||
    (await git(root, ['ls-files', '--error-unmatch', '--', SHARED.attributes])).code !== 1 ||
    (await git(root, ['cat-file', '-e', `@{u}:${SHARED.attributes}`])).code !== 0
  )
    return run();
  fs.rmSync(ours, { force: true });
  try {
    return await run();
  } finally {
    if (!fs.existsSync(ours)) fs.writeFileSync(ours, had);
  }
}

type Pulled = { kind: 'pulled' } | { kind: 'conflict'; files: string[] };
// GitHub's branch as last fetched: a fast-forward when only it moved ahead, a rebase when both sides did. It merges what
// was fetched and fetches nothing, so it brings in exactly the commits the caller has looked at. A rebase that stops only
// on the boards under fenmyr/ takes GitHub's for them and goes on, since this computer's boards, with GitHub's changes
// read in already, are put back after (repoRead.ts); any other clash stops at once and leaves the files as they were,
// naming the ones that clashed.
export async function pull(root: string): Promise<Pulled> {
  const s = await status(root);
  if (s.kind !== 'repo' || !s.upstream) throw new Error('This branch has no GitHub copy to pull from.');
  return makeWay(s.root, () => bringIn(s));
}
async function bringIn(s: Extract<GitStatus, { kind: 'repo' }>): Promise<Pulled> {
  const ff = await git(s.root, ['merge', '--ff-only', '--quiet', '@{u}']);
  if (ff.code === 0) return { kind: 'pulled' };
  if (/would be overwritten|uncommitted|unstaged/i.test(ff.err))
    throw new Error('Commit your changes first, then pull.');
  const as = { GIT_EDITOR: 'true', GIT_COMMITTER_NAME: 'Fenmyr', GIT_COMMITTER_EMAIL: 'fenmyr@localhost' };
  // one of the steps below failed or was stopped, so what it was to say or do is unknown: everything goes back
  const giveUp = async (said: string) => {
    await git(s.root, ['rebase', '--abort']);
    return new Error(plain(said) || 'Git stopped before the pull was done. Try again in a minute.');
  };
  let step = await runGit(s.root, ['rebase', '--quiet', '@{u}'], 120, as);
  for (let left = 1000; step.code !== 0 && left > 0; left--) {
    const files = (await git(s.root, ['diff', '--name-only', '--diff-filter=U'])).out.split('\n').filter(Boolean);
    if (!files.length) throw await giveUp(step.err.toString('utf8').trim());
    if (files.some(f => !f.startsWith(`${BOARD_HOME.top}/`))) {
      await git(s.root, ['rebase', '--abort']);
      return { kind: 'conflict', files };
    }
    for (const f of files) {
      const theirs = await git(s.root, ['ls-tree', '--name-only', 'HEAD', '--', f]);
      if (theirs.code !== 0) throw await giveUp(theirs.err);
      const took = await git(s.root, theirs.out.trim() ? ['checkout', 'HEAD', '--', f] : ['rm', '-q', '--', f]);
      if (took.code !== 0) throw await giveUp(took.err);
    }
    const added = await git(s.root, ['add', '-A', '--', BOARD_HOME.top]);
    if (added.code !== 0) throw await giveUp(added.err);
    step = await runGit(s.root, ['rebase', '--continue'], 120, as);
    if (step.code === null) throw await giveUp('');
    // a commit that only changed boards may have nothing left of its own. It is skipped only on git's word: git stopped
    // before it answers has no code, and the commit may hold more
    if (step.code !== 0 && (await git(s.root, ['diff', '--cached', '--quiet'])).code === 0)
      step = await runGit(s.root, ['rebase', '--skip'], 120, as);
  }
  if (step.code !== 0) throw await giveUp(step.err.toString('utf8').trim());
  return { kind: 'pulled' };
}

// After a conflict: this computer's version goes to a new branch on GitHub, so nothing is lost.
export async function keepMine(root: string, branch: string, credential: Credential) {
  if (!/^(prototype|project)\/[a-z0-9-]+$/.test(branch))
    throw new HostError('bad-args', "That isn't a branch name Fenmyr makes.");
  const s = await status(root);
  if (s.kind !== 'repo') throw new Error("This repo isn't there any more.");
  const sw = await git(s.root, ['switch', '-c', branch]);
  if (sw.code !== 0) throw new Error(plain(sw.err));
  const r = await remote(s.root, credential, ['push', '-u', 'origin', branch]);
  if (r.code !== 0) throw new Error(plain(r.err));
  return status(s.root);
}

// After a conflict: GitHub's version. This computer's commit is kept on a hidden ref first, so it can be found again.
// --keep, not --hard: work that isn't committed stays, and git refuses, changing nothing, when it would be overwritten.
export async function takeTheirs(root: string) {
  const s = await status(root);
  if (s.kind !== 'repo' || !s.upstream) throw new Error('This branch has no GitHub copy.');
  const kept = await git(s.root, ['update-ref', `refs/fenmyr/before-pull/${Date.now()}`, 'HEAD']);
  if (kept.code !== 0) throw new Error(plain(kept.err));
  const r = await makeWay(s.root, () => git(s.root, ['reset', '--keep', '@{u}']));
  if (r.code !== 0)
    throw new Error(
      /not uptodate|would be overwritten/i.test(r.err)
        ? 'GitHub’s version would replace changes you haven’t committed. Commit them first, then pull again.'
        : plain(r.err),
    );
  return status(s.root);
}
