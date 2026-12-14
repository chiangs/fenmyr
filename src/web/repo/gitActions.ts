import { type CommitScope, inCommit, PROTOTYPES } from '../../shared/repos.ts';
import { session } from '../core/state.ts';
import { say } from '../myra/say.ts';
import { hostBusy, stillBuildingIn } from '../proto/buildWait.ts';
import { askGit } from './askGit.ts';
import { placeOf, type RepoPlace } from './codeFolder.ts';
import { renderGitBar } from './gitbar.ts';
import { pullNow } from './sync.ts';

// What Myra and the git bar may do with git. Nothing runs without the person's say-so: a commit takes one tap, a push a
// button that names where it goes.
const failed = (e: unknown) => say(e instanceof Error ? e.message : String(e), 8000);
const repoName = (place: RepoPlace) => place.root.split('/').pop() ?? place.root;

// a prototype's own changes when one is open, or every prototype's
const scopeOf = ({ proto }: RepoPlace): CommitScope =>
  proto ? { kind: 'prototype', dir: proto.proto.dir } : { kind: 'project' };

async function commit(place: RepoPlace, message: string) {
  const done = await Fenmyr.gitCommit({ root: place.root, scope: scopeOf(place), message });
  if (done.kind === 'busy') return hostBusy('commit');
  say('Committed. This version is in the history now ✦', 4000);
  return renderGitBar();
}

// message: the one she suggests, or a plain one when it's empty
export async function askCommit(place: RepoPlace | null, message: string) {
  if (!place || stillBuildingIn(place.root, 'commit')) return;
  const { root, project, proto } = place,
    s = await Fenmyr.gitStatus(root).catch(() => null),
    scope = scopeOf(place),
    changed = s?.kind === 'repo' ? s.changed.filter(c => inCommit(scope, c.path)) : [];
  if (!changed.length)
    return say(`There’s nothing new in ${proto ? 'this prototype' : 'this project’s prototypes'} to commit.`, 5000);
  const folder = scope.kind === 'prototype' ? scope.dir : PROTOTYPES,
    own = changed.filter(c => c.path.startsWith(`${folder}/`)).length,
    shared = changed.length - own,
    repo = repoName(place),
    count = (n: number) => (n === 1 ? '1 changed file' : `${n} changed files`),
    files = [
      own ? `${count(own)} in ${repo}/${folder}` : '',
      shared ? `${count(shared)} every prototype shares in ${repo}/${PROTOTYPES}` : '',
    ]
      .filter(Boolean)
      .join(' and '),
    branch = s?.kind === 'repo' ? (s.branch ?? 'this branch') : 'this branch',
    said = message.trim() || `Update ${proto ? proto.name : project.name}`;
  askGit(
    `Commit ${files} to ${branch}? Message: “${said}”`,
    'Committing saves this version in the project’s history, so you can always come back to it. It stays on this computer until you push, which sends it to GitHub.',
    [
      {
        label: 'Commit',
        cls: 'next',
        // asked before a build began
        held: () => stillBuildingIn(root, 'commit'),
        run: () => commit(place, said).catch(failed),
      },
      { label: 'Not now', quiet: true, run: () => {} },
    ],
  );
}

async function askPush(place: RepoPlace) {
  const { root, project } = place,
    s = await Fenmyr.gitStatus(root).catch(() => null);
  if (s?.kind !== 'repo' || !s.branch) return say('There’s no branch to push.', 5000);
  if (!s.head) return say('There’s nothing to push yet. Commit this prototype first, then push.', 6000);
  const origin = s.remotes.find(r => r.name === 'origin')?.url;
  if (!origin) return say('This project isn’t on GitHub yet. Its Repo… menu can put it there.', 6000);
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
              void renderGitBar();
            })
            .catch(failed),
      },
      { label: 'Not now', quiet: true, run: () => {} },
    ],
  );
}

// From the git bar or Myra's "git" reply: the question for that action, about the open prototype.
export function gitAction(action: string, message = '') {
  const place = session.board ? placeOf(session.board) : null;
  if (!place?.proto) return;
  if (action === 'commit') return askCommit(place, message);
  if (action === 'pull') return stillBuildingIn(place.root, 'pull') ? undefined : pullNow(place);
  return action === 'push' ? askPush(place) : undefined;
}
