import { boardCount } from '../../shared/boardCopy.ts';
import type { GitStatus } from '../../shared/ops.ts';
import { inCommit } from '../../shared/repos.ts';
import { appState } from '../core/state.ts';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// What git last said of each linked project's repo. The git bar and the mark on a project's row both read it, and every
// read goes through here, so they never disagree.
const known = new Map<string, GitStatus | null>();
const asked = new Map<string, number>();
// told of each read that is kept, by its repo: what else reads a repo's files, such as a prototype's kit offer, which a
// commit in the git bar can change, then reads again
const readers = new Set<(root: string) => void>();
export const afterRepoRead = (fn: (root: string) => void) => void readers.add(fn);

/** Asks git about a repo and redraws the projects' marks. Null when git can't be asked. */
export async function readRepo(root: string) {
  const turn = (asked.get(root) ?? 0) + 1;
  asked.set(root, turn);
  const s = await Fenmyr.gitStatus(root).catch(() => null);
  // reads overlap and can be answered out of order, so only the newest is kept
  if (asked.get(root) === turn) {
    known.set(root, s);
    paintMarks();
    for (const fn of readers) fn(root);
  }
  return s;
}

// two projects can be linked to one repo, which is read once
const linkedRoots = () => new Set(appState.projects.flatMap(p => (p.repo ? [p.repo.path] : [])));

// one repo at a time, so a person with many projects doesn't start a git for each at once
let line: Promise<unknown> = Promise.resolve();
const readNext = (root: string) => {
  line = line.then(() => readRepo(root));
};

/** Reads the repo of each project seen for the first time, at start-up or just linked, whether or not its row is drawn. */
export function readNew() {
  for (const root of linkedRoots())
    if (!asked.has(root)) {
      asked.set(root, 0);
      readNext(root);
    }
}

/** Reads every linked project's repo again but `but`, which the bar is reading. */
export function readOthers(but: string | undefined) {
  for (const root of linkedRoots()) if (root !== but) readNext(root);
}

/** What waits in a repo, as Myra is told it: files of its prototypes, and commits. Undefined until git has been asked. */
export function repoFacts(root: string) {
  const s = known.get(root);
  if (s?.kind !== 'repo') return undefined;
  const mine = s.changed.filter(c => inCommit({ kind: 'project' }, c.path)),
    boards = boardCount(mine);
  return {
    branch: s.branch,
    toCommit: mine.length - boards,
    boardsToCommit: boards || undefined,
    toPush: s.ahead,
    toPull: s.behind,
    online: s.remotes.length > 0,
    // the counts are against GitHub's copy of the branch, so with none they are 0 and say nothing
    neverPushed: !s.upstream || undefined,
  };
}

// what waits in a repo, in the words of the mark's tooltip; empty when nothing does
function waiting(root: string) {
  const s = repoFacts(root);
  if (!s) return '';
  return [
    s.toCommit ? `${plural(s.toCommit, 'file')} to commit` : '',
    s.boardsToCommit ? `${plural(s.boardsToCommit, 'board')} to commit` : '',
    s.toPush ? `${plural(s.toPush, 'commit')} to push` : '',
    s.toPull ? `${plural(s.toPull, 'commit')} to pull` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function paint(el: HTMLElement) {
  const words = waiting(el.dataset.root ?? '');
  el.hidden = !words;
  // what the mark means, then what waits
  el.dataset.tip = `Waiting in this project’s repo\n${words}. Click to open the git bar.`;
  el.setAttribute('aria-label', `Waiting in this project’s repo: ${words}. Click to open the git bar.`);
}

function paintMarks() {
  for (const el of document.querySelectorAll<HTMLElement>('.repo-mark')) paint(el);
}

/** The mark after a linked project's name: shown while its repo has something to commit, push or pull. A press runs
 *  `open`, and leaves the row it sits on as it is. */
export function repoMark(root: string, open: () => void) {
  const el = document.createElement('button');
  el.type = 'button';
  // the board list is at the window's left edge, so the tooltip runs right from the mark
  el.className = 'repo-mark';
  el.dataset.tipAt = 'below-start';
  el.dataset.root = root;
  el.onclick = e => {
    e.stopPropagation();
    open();
  };
  el.innerHTML = Icon('git-branch', { size: 13 });
  paint(el);
  return el;
}
