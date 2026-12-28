// Bringing in what GitHub has: a pull, and the two ways on from one that clashed.
import fs from 'node:fs';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import type { GitStatus } from '../shared/ops.ts';
import { BOARD_HOME, SHARED } from '../shared/repos.ts';
import { type Credential, git, plain, remote, runGit, status, unanswered } from './git.ts';
import { ATTRIBUTES } from './protoStarter.ts';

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

const STOPPED = 'Git stopped before the pull was done. Try again in a minute.';
const HALF_DONE =
  'Git stopped partway through the pull. Your boards are as you left them, and Fenmyr puts the rest back when it can. Pull again in a minute.';

// where git keeps a rebase that is under way, or undefined; read from disk, since it is asked when git has just failed
function rebaseUnderWay(root: string) {
  const at = path.join(root, '.git');
  try {
    const there = fs.statSync(at).isDirectory() ? null : /^gitdir: (.+)$/m.exec(fs.readFileSync(at, 'utf8'))?.[1];
    const folder = there ? path.resolve(root, there.trim()) : at;
    return ['rebase-merge', 'rebase-apply'].map(name => path.join(folder, name)).find(f => fs.existsSync(f));
  } catch {
    return undefined;
  }
}
// left in git's own folder for the rebase, so it goes when the rebase does and never marks one the person started
const MARK = 'fenmyr-pull';
/** Whether a pull of Fenmyr's stopped partway here and couldn't go back. */
export function halfDone(root: string) {
  const at = rebaseUnderWay(root);
  return at !== undefined && fs.existsSync(path.join(at, MARK));
}
export function refuseHalfDone(root: string) {
  if (halfDone(root)) throw new Error(HALF_DONE);
}

// Everything goes back as it was before the pull. What hung a step can hang this too, so it is tried twice, then marked to
// be finished later.
async function abort(root: string) {
  for (let tries = 0; tries < 2; tries++) {
    const r = await git(root, ['rebase', '--abort']);
    if (r.code === 0) return;
    const at = rebaseUnderWay(root);
    if (at === undefined) return;
    fs.writeFileSync(path.join(at, MARK), '');
  }
  throw new Error(HALF_DONE);
}

/** Finishes going back from a pull that stopped partway, with the boards set aside by the caller. Going back resets every
 *  file git tracks, so a file changed since the pull stopped, as a build may, is kept as it is now. */
export async function goBack(root: string) {
  const changed = await git(root, ['diff', '--name-only', '-z', '--', '.', `:(exclude)${BOARD_HOME.top}`]);
  if (changed.code !== 0) throw new Error(HALF_DONE);
  const now = changed.out
    .split('\0')
    .filter(Boolean)
    .map(f => path.join(root, f))
    .map(file => ({ file, body: fs.existsSync(file) ? fs.readFileSync(file) : null }));
  await abort(root);
  for (const { file, body } of now) {
    if (body === null) fs.rmSync(file, { force: true });
    else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, body);
    }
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
  // a step below failed, or was stopped and so said and did nothing that can be relied on
  const giveUp = async (said: string) => {
    await abort(s.root);
    return new Error(said ? plain(said) : STOPPED);
  };
  let step = await runGit(s.root, ['rebase', '--quiet', '@{u}'], 120, as);
  for (let left = 1000; step.code !== 0 && left > 0; left--) {
    const clashed = await git(s.root, ['diff', '--name-only', '--diff-filter=U']),
      files = clashed.out.split('\n').filter(Boolean);
    if (unanswered(clashed)) throw await giveUp('');
    if (!files.length) throw await giveUp(step.err.toString('utf8').trim());
    if (files.some(f => !f.startsWith(`${BOARD_HOME.top}/`))) {
      await abort(s.root);
      return { kind: 'conflict', files };
    }
    for (const f of files) {
      const theirs = await git(s.root, ['ls-tree', '--name-only', 'HEAD', '--', f]);
      if (theirs.code !== 0) throw await giveUp(theirs.err);
      const took = await git(s.root, theirs.out.trim() ? ['checkout', 'HEAD', '--', f] : ['rm', '-q', '--', f]);
      if (took.code !== 0) throw await giveUp(took.err);
    }
    // it fails when GitHub has nothing left under fenmyr/ or ignores it, and then there is nothing to add
    if (unanswered(await git(s.root, ['add', '-A', '--', BOARD_HOME.top]))) throw await giveUp('');
    step = await runGit(s.root, ['rebase', '--continue'], 120, as);
    if (unanswered(step)) throw await giveUp('');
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
