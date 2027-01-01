// How far a checkout is behind the branch a plan is read against, after fetching it. The session-start hook and
// tools/plan-stamp.ts both ask, so a plan is never read from a checkout older than main without anyone being told.
import { spawnSync } from 'node:child_process';

export type Behind = { behind: number; head: string; tip: string };

/** Fetches `branch` from origin and counts the commits on it that `dir`'s HEAD lacks. Null when git can't say. */
export function behindOf(dir: string, branch = 'main', env: NodeJS.ProcessEnv = process.env): Behind | null {
  const git = (...args: string[]) => spawnSync('git', args, { cwd: dir, encoding: 'utf8', env, timeout: 20000 });
  // a failed fetch, offline for one, still leaves the last origin/<branch> to count against
  git('fetch', '--quiet', 'origin', branch);
  const count = git('rev-list', '--count', `HEAD..origin/${branch}`),
    head = git('rev-parse', '--short', 'HEAD'),
    tip = git('rev-parse', '--short', `origin/${branch}`);
  if (count.status !== 0 || head.status !== 0 || tip.status !== 0) return null;
  return { behind: Number(count.stdout.trim()), head: head.stdout.trim(), tip: tip.stdout.trim() };
}

/** What to do about it, for a person or a session to read. */
export const behindWords = (b: Behind, branch = 'main') =>
  `This checkout (${b.head}) is ${b.behind} commit${b.behind === 1 ? '' : 's'} behind origin/${branch} (${b.tip}). ` +
  `Read, search, build and try in a worktree of it, not here: ` +
  `git worktree add --detach .claude/worktrees/${branch.replace(/\W+/g, '-')} origin/${branch}`;
