import { inRepoOf } from '../../shared/boardHome.ts';
import type { Project } from '../../shared/model.ts';
import {
  BOARD_HOME,
  type CommitScope,
  folderName,
  type GitHubRepo,
  githubOf,
  inCommit,
  PROTOTYPES,
} from '../../shared/repos.ts';
import { codeOf } from '../core/base.ts';
import { appState, session } from '../core/state.ts';
import { openBoard } from '../library/openBoard.ts';
import { HELD } from '../myra/replyView.ts';
import { say } from '../myra/say.ts';
import { hostBusy, stillBuildingIn } from '../proto/buildWait.ts';
import { askGit } from './askGit.ts';
import { openPlace, type RepoPlace, scopeOf, wholeRepo } from './codeFolder.ts';
import { boardWords, joinsFirst } from './commitWords.ts';
import { repoChanged } from './gitbar.ts';
import { committedWords } from './nextStep.ts';
import { publicNote } from './publicRepo.ts';
import { plural } from './states.ts';
import { fetchNow, pullNow, readIn } from './sync.ts';

// What Myra and the git bar may do with git. Nothing runs without the person's say-so: a commit takes one tap, a push a
// button that names where it goes.
const failed = (e: unknown) => say(e instanceof Error ? e.message : String(e), 8000);
const repoName = (place: RepoPlace) => folderName(place.root);
// the GitHub repo a push goes to: origin's, else the first remote's
const githubIn = (remotes: { name: string; url: string }[]): GitHubRepo | null => {
  const url = (remotes.find(r => r.name === 'origin') ?? remotes[0])?.url;
  return url ? githubOf(url) : null;
};

async function commit(place: RepoPlace, message: string) {
  const done = await Fenmyr.gitCommit({ root: place.root, scope: scopeOf(place), message });
  if (done.kind === 'busy') return hostBusy('commit');
  say(committedWords(done, 'This version', pushWaits(place.root)), 6000);
  return repoChanged(place.root);
}

// message: the one she suggests, or a plain one when it's empty
export async function askCommit(place: RepoPlace | null, message: string) {
  if (!place || stillBuildingIn(place.root, 'commit')) return;
  const { root, project, proto } = place,
    s = await Fenmyr.gitStatus(root).catch(() => null),
    scope = scopeOf(place),
    changed = s?.kind === 'repo' ? s.changed.filter(c => inCommit(scope, c.path)) : [];
  if (!changed.length)
    return say(`There’s nothing new in ${proto ? 'this prototype' : 'this project'} to commit.`, 5000);
  const notes = scope.kind === 'project' ? await Fenmyr.commitNotes(root).catch(() => null) : null,
    gh = s?.kind === 'repo' ? githubIn(s.remotes) : null,
    warning = notes && gh && joinsFirst(changed, notes) ? await publicNote(project, gh) : '',
    folder = scope.kind === 'prototype' ? scope.dir : PROTOTYPES,
    own = changed.filter(c => c.path.startsWith(`${folder}/`)).length,
    fenmyrFiles = changed.filter(c => c.path.startsWith(`${BOARD_HOME.top}/`)).length,
    shared = changed.length - own - fenmyrFiles,
    repo = repoName(place),
    count = (n: number) => (n === 1 ? '1 changed file' : `${n} changed files`),
    files = [
      own ? `${count(own)} in ${repo}/${folder}` : '',
      shared ? `${count(shared)} every prototype shares in ${repo}/${PROTOTYPES}` : '',
      fenmyrFiles ? `${count(fenmyrFiles)} in ${repo}/${BOARD_HOME.top}` : '',
    ]
      .filter(Boolean)
      .join(' and '),
    branch = s?.kind === 'repo' ? (s.branch ?? 'this branch') : 'this branch',
    said = message.trim() || `Update ${proto ? proto.name : project.name}`;
  askGit(
    `Commit ${files} to ${branch}? Message: “${said}”`,
    [
      ...boardWords(
        changed,
        notes ?? { tooBig: [], firstTime: [] },
        id => appState.boardList.find(b => b.id === id)?.name,
        warning,
      ),
      'Committing saves this version in the project’s history, so you can always come back to it. It stays on this computer until you push, which sends it to GitHub.',
    ]
      .filter(Boolean)
      .join(' '),
    [
      {
        label: 'Commit',
        cls: 'next',
        // asked before a build began
        held: () => stillBuildingIn(root, 'commit'),
        run: () =>
          commit(place, said).catch(e => {
            failed(e);
            // GitHub's boards are still to be read in after a link, and a fetch does that
            if (codeOf(e) === 'refused') void fetchNow(place, true);
          }),
      },
      { label: 'Not now', quiet: true, run: () => {} },
    ],
  );
}

export async function askPush(place: RepoPlace) {
  const { root, project, proto } = place,
    s = await Fenmyr.gitStatus(root).catch(() => null);
  if (s?.kind !== 'repo' || !s.branch) return say('There’s no branch to push.', 5000);
  if (!s.head)
    return say(
      `There’s nothing to push yet. Commit ${proto ? 'this prototype' : 'your prototypes'} first, then push.`,
      6000,
    );
  const origin = s.remotes.find(r => r.name === 'origin')?.url;
  if (!origin) return say('This project isn’t on GitHub yet. Its Repo… menu can put it there.', 6000);
  const waiting = waitingOn(project);
  if (waiting.length) return askReviewFirst(waiting);
  const account = project.repo?.github?.account ?? '',
    branch = s.branch;
  askGit(
    `Push ${branch} of ${repoName(place)} to ${origin}?`,
    'Pushing sends your commits to GitHub, where the project’s online copy lives. Everyone who can see that repo will see them.',
    [
      {
        label: `Push ${branch} to ${origin.replace(/^https:\/\/|^git@|\.git$/g, '')}`,
        cls: 'danger',
        run: () =>
          Fenmyr.gitPush({ root, account })
            .then(() => {
              say('Pushed. GitHub has this version now ✦', 4000);
              void repoChanged(root);
            })
            .catch(e => {
              failed(e);
              // GitHub may have moved on: fetching reads in the other computer's boards and offers the Pull it asks for
              void fetchNow(place);
            }),
      },
      { label: 'Not now', quiet: true, run: () => {} },
    ],
  );
}

/** Push first, from the question before a project is deleted: what isn't committed of its boards and prototypes is
 *  committed as a project's commit is, then everything is pushed. True once it is all on GitHub. Answers false, having
 *  said why, while a build runs or the other computer's changes wait to be looked at. */
export async function pushFirst(project: Project) {
  const root = project.repo?.path;
  if (!root || stillBuildingIn(root, 'commit')) return false;
  // after a link, GitHub's boards may still be to read in, and nothing goes before they are
  await readIn(wholeRepo(project));
  const waiting = waitingOn(project);
  if (waiting.length) {
    askReviewFirst(waiting);
    return false;
  }
  const s = await Fenmyr.gitStatus(root),
    scope: CommitScope = { kind: 'project' };
  if (s.kind === 'repo' && s.changed.some(c => inCommit(scope, c.path))) {
    const done = await Fenmyr.gitCommit({ root, scope, message: `Update ${project.name}` });
    if (done.kind === 'busy') {
      hostBusy('commit');
      return false;
    }
  }
  await Fenmyr.gitPush({ root, account: project.repo?.github?.account ?? '' });
  say('Pushed. GitHub has this version now ✦', 4000);
  void repoChanged(root);
  return true;
}

// The boards of a project that keep changes from the other computer clashing with this one's: the open board as it is
// now, the others as the library last read them.
function waitingOn(project: Project) {
  const lib = { projects: appState.projects, folders: appState.folders },
    open = session.board;
  return appState.boardList.filter(
    b =>
      (b.id === open?.id ? (open.clashes?.length ?? 0) : (b.clashes ?? 0)) > 0 &&
      inRepoOf(lib, appState.boardList, b.id, project.id),
  );
}

/** Whether a push from this repo would first ask for a look at the other computer's changes. */
export const pushWaits = (root: string) =>
  appState.projects.some(p => p.repo?.path === root && waitingOn(p).length > 0);

// Push waits while the other computer's changes wait to be looked at: pushed now, this computer's side of each would
// go to GitHub as if it had been chosen.
function askReviewFirst(boards: { id: string; name: string }[]) {
  const names = boards.map(b => `“${b.name}”`),
    which = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  askGit(
    `Look at ${plural(boards.length, 'board')} before pushing`,
    `The other computer changed ${which} too, in the same places as this one. Choose which to keep there first, then push.`,
    [
      ...boards.slice(0, 3).map(b => ({ label: `Open “${b.name}”`, cls: 'next', run: () => void openBoard(b.id) })),
      { label: 'Not now', quiet: true, run: () => {} },
    ],
  );
}

// Pull from the bar is the person's own press, so it runs. When it is Myra's idea, she asks.
export async function askPull(place: RepoPlace) {
  const { root } = place,
    repo = repoName(place);
  if (stillBuildingIn(root, 'pull')) return;
  const s = await fetchNow(place);
  if (!s) return say(`I couldn’t check ${repo} against GitHub just now.`, 6000);
  if (!s.remotes.length) return say('This project isn’t on GitHub yet. Its Repo… menu can put it there.', 6000);
  if (!s.behind) return say(`GitHub has nothing new for ${repo}.`, 5000);
  askGit(
    `Pull ${plural(s.behind, 'commit')} from GitHub into ${s.branch ?? 'this branch'} of ${repo}?`,
    'Pulling brings in what was pushed from somewhere else. If the same file changed here too, nothing is changed until you choose which to keep.',
    [
      {
        label: 'Pull',
        cls: 'next',
        // asked before a build began
        held: () => stillBuildingIn(root, 'pull'),
        run: () => once('pull', place),
      },
      { label: 'Not now', quiet: true, run: () => {} },
    ],
  );
}

const ACTIONS = {
  commit: (place: RepoPlace) => askCommit(place, ''),
  push: askPush,
  pull: (p: RepoPlace) => pullNow(p),
};
type Action = keyof typeof ACTIONS;
const isAction = (a: string): a is Action => Object.hasOwn(ACTIONS, a);

// What is under way in each repo. The bar is drawn again while a pull runs, so its button can't be what remembers.
const doing = new Set<string>();
const keyOf = (action: Action, root: string) => `${action} ${root}`;

/** Whether the person's pull of this repo is still running, for the bar's button. */
export const isPulling = (root: string) => doing.has(keyOf('pull', root));

// Pressed again before it has asked or ended, an action does nothing: two pulls would meet in the same files. A press that
// did nothing, here or at the host, resolves to HELD, so a question of hers keeps its buttons.
async function once(action: Action, place: RepoPlace) {
  const key = keyOf(action, place.root);
  if (doing.has(key)) return HELD;
  doing.add(key);
  try {
    if (action === 'pull') void repoChanged(place.root);
    return await ACTIONS[action](place);
  } finally {
    doing.delete(key);
    if (action === 'pull') void repoChanged(place.root);
  }
}

// From the git bar: the question for that action, about the project in view.
export function gitAction(action: string) {
  const place = openPlace();
  if (!place || !isAction(action) || (action === 'pull' && stillBuildingIn(place.root, 'pull'))) return;
  return once(action, place);
}
