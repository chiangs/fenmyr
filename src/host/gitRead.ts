// Reading a linked repo with git, for what another computer put there (repoRead.ts) and for what the repo holds when a
// project is linked to it again (repoAgain.ts): names and files at a commit. A git that never answered is an error, not an
// empty answer.
import { BOARD_HOME } from '../shared/repos.ts';
import { runGit, unanswered } from './git.ts';

const NO_ANSWER = 'Git couldn’t read this project’s repo. Try again in a minute.';
// An answer that never came, taken for a no, would have what GitHub has marked as read when it never was.
const ask = async (root: string, args: string[], input?: string) => {
  const r = await runGit(root, args, 30, {}, input);
  if (unanswered(r)) throw new Error(NO_ANSWER);
  return r;
};
/** The output of a git command, or null when it failed. */
export const text = async (root: string, args: string[]) => {
  const r = await ask(root, args);
  return r.code === 0 ? r.out.toString('utf8') : null;
};
/** The names a git command lists, where failing is never the same as listing none. */
export const list = async (root: string, args: string[]) => {
  const out = await text(root, args);
  if (out === null) throw new Error(NO_ANSWER);
  return out.split('\0').filter(Boolean);
};
/** Whether commit `a` is in the history of `b`. A commit the repo doesn't hold isn't. */
export const isAncestor = async (root: string, a: string, b: string) =>
  (await ask(root, ['merge-base', '--is-ancestor', a, b])).code === 0;

/** GitHub's branch as last fetched: the one this branch follows, or origin's of the same name when it follows none, which
 *  a push goes to all the same. Null when there is no GitHub copy. */
export async function theirsOf(root: string) {
  const commit = async (ref: string) => (await text(root, ['rev-parse', '--verify', '-q', ref]))?.trim() || null,
    followed = await commit('@{u}');
  if (followed) return followed;
  const branch = (await text(root, ['symbolic-ref', '-q', '--short', 'HEAD']))?.trim();
  return branch ? commit(`refs/remotes/origin/${branch}`) : null;
}

/** Whether a path is a board's copy, fenmyr/boards/<id>.json, and not a file in a folder under it. */
export const isCopy = (file: string) =>
  file.startsWith(`${BOARD_HOME.boards}/`) &&
  file.endsWith('.json') &&
  !file.slice(BOARD_HOME.boards.length + 1).includes('/');
/** The board a copy is of. */
export const idOf = (file: string) => file.slice(BOARD_HOME.boards.length + 1, -'.json'.length);

/** Many files at given commits (`<commit>:<path>`), read by one git call: each its bytes, or null when it isn't there. */
export async function blobs(root: string, specs: readonly string[]): Promise<(Buffer | null)[]> {
  if (!specs.length) return [];
  const r = await ask(root, ['cat-file', '--batch'], specs.map(spec => `${spec}\n`).join(''));
  if (r.code !== 0) throw new Error(NO_ANSWER);
  const found: (Buffer | null)[] = [];
  let at = 0;
  for (let i = 0; i < specs.length; i++) {
    const end = r.out.indexOf(10, at);
    if (end < 0) found.push(null);
    else {
      const head = r.out.toString('utf8', at, end).split(' ');
      at = end + 1;
      if (head[1] !== 'blob') found.push(null);
      else {
        const size = Number(head[2]);
        found.push(r.out.subarray(at, at + size));
        at += size + 1;
      }
    }
  }
  return found;
}

const parsed = (b: Buffer | null): unknown => {
  try {
    return b ? JSON.parse(b.toString('utf8')) : null;
  } catch {
    return null;
  }
};

/** Files at given commits, each parsed as JSON; null when it isn't there, isn't JSON, or has no commit to read it at. */
export async function readAll(root: string, wanted: { at: string | null; file: string }[]): Promise<unknown[]> {
  const asked = wanted.filter(w => w.at !== null),
    found = (
      await blobs(
        root,
        asked.map(w => `${w.at}:${w.file}`),
      )
    ).map(parsed);
  return wanted.map(w => (w.at === null ? null : (found.shift() ?? null)));
}
