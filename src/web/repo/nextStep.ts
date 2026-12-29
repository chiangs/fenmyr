// What comes next between this computer and GitHub, worked out from what git last said of a repo. The git bar's lit button
// and what Myra says after a commit both read it, so they never point two ways.
import type { GitStatus } from '../../shared/ops.ts';

type Next = { kind: 'pull'; commits: number } | { kind: 'push' };

/** The step GitHub is waiting for, or null. GitHub refuses a push while it has commits this computer doesn't, so a pull
 *  comes first. A push goes to origin, so without one there is no step. */
export function nextStep(s: GitStatus): Next | null {
  if (s.kind !== 'repo' || !s.head || !s.branch || !s.remotes.some(r => r.name === 'origin')) return null;
  if (s.behind > 0) return { kind: 'pull', commits: s.behind };
  return s.ahead > 0 || !s.upstream ? { kind: 'push' } : null;
}

/** What Myra says once a commit is in: `what` is in the history, then the next step when there is one. held: boards wait to
 *  be reviewed, and a push waits for that. */
export function committedWords(s: GitStatus, what = 'This version', held = false) {
  const said = `Committed. ${what} is in the history now`,
    next = nextStep(s);
  if (!next || (held && next.kind === 'push')) return `${said} ✦`;
  return next.kind === 'push'
    ? `${said}. Next, push it to GitHub ✦`
    : `${said}. GitHub has newer commits, so pull those next, then push ✦`;
}
