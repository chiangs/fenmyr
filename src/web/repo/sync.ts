import type { Board } from '../../shared/model.ts';
import { protoSlug } from '../../shared/repos.ts';
import { appState, session } from '../core/state.ts';
import { homeAt } from '../library/home.ts';
import { whenLibraryRead } from '../library/nesting.ts';
import { say } from '../myra/say.ts';
import { startBuild } from '../proto/build.ts';
import { hostBusy, stillBuildingIn } from '../proto/buildWait.ts';
import { renderCode } from '../proto/code.ts';
import { renderPreview } from '../proto/preview.ts';
import { askGit } from './askGit.ts';
import { openPlace, type RepoPlace, wholeRepo } from './codeFolder.ts';
import { renderGitBar, repoChanged } from './gitbar.ts';
import { readNew } from './states.ts';

// Keeping a project's repo in step with GitHub: a fetch when the person comes into the project, then every hour, and
// before Myra builds. Fetching only reads; pulling is asked for, and a clash never leaves files half-merged.
const HOUR = 60 * 60 * 1000;

// read when it's used: the project may have been put on GitHub since the question was asked
const account = ({ project }: RepoPlace) =>
  appState.projects.find(p => p.id === project.id)?.repo?.github?.account ?? '';
const failed = (e: unknown) => say(e instanceof Error ? e.message : String(e), 8000);

// the repo's files changed, so an open prototype of it is drawn again
async function catchUp({ root }: RepoPlace) {
  const here = openPlace();
  if (here?.root !== root) return;
  await Promise.all([renderGitBar(), here.proto && renderCode(here.proto), here.proto && renderPreview(here.proto)]);
}

export async function fetchNow(place: RepoPlace | null) {
  if (!place) return null;
  const s = await Fenmyr.gitFetch({ root: place.root, account: account(place) }).catch(() => null);
  void repoChanged(place.root);
  return s?.kind === 'repo' ? s : null;
}

// the repo of the project the person was last in, and what the bar was last drawn for
let last: string | undefined,
  seen = '';

// the bar follows, and GitHub is asked when they come into another project, or `always`
function entered(place: RepoPlace | null, always: boolean) {
  seen = keyOf(place);
  void renderGitBar();
  if (place && (always || place.root !== last)) void fetchNow(place);
  last = place?.root;
}
const keyOf = (place: RepoPlace | null) =>
  JSON.stringify([place?.root, place?.proto?.id, homeAt !== null, session.board?.id]);

/** A board opened. A prototype is always checked against GitHub, since Myra may build on it next. */
export const boardEntered = (b: Board) => entered(openPlace(), b.kind === 'prototype');

// The library was read: Home may show another level, a project may have been linked or unlinked, or the open board moved.
// Nothing happens while the same project is in view the same way.
function placeSettled() {
  const place = openPlace();
  if (keyOf(place) !== seen) entered(place, false);
}

// one at a time; a repo that can't be reached is tried again next time
async function fetchAll() {
  for (const project of [...appState.projects]) await fetchNow(wholeRepo(project));
}

/** The bar follows the project in view, and every hour GitHub is asked about every linked one. */
export function initSync() {
  whenLibraryRead(() => {
    placeSettled();
    readNew();
  });
  setInterval(() => void fetchAll(), HOUR);
}

// the request a pull put off, to make again once the person has taken GitHub's version
type Redo = { request: string; vibe?: { reading: string } };

function clash(place: RepoPlace, files: string[], redo: Redo | null) {
  const { root, project, proto } = place,
    work = proto ? `prototype/${proto.proto.dir.split('/').pop() ?? 'work'}` : `project/${protoSlug(project.name)}`,
    branch = `${work}-${new Date().toISOString().slice(0, 10)}`;
  askGit(
    `${files.join(', ')} changed both here and on GitHub, so git can't combine them. I've left everything as it was.`,
    redo
      ? 'Keep your version on a new branch so nothing is lost, or take GitHub’s version and I’ll make my last change again on top of it.'
      : 'Keep your version on a new branch so nothing is lost, or take GitHub’s version in its place.',
    [
      {
        label: 'Keep mine on a new branch',
        cls: 'next',
        // a new branch where this one is, then a push, changes no file a build is writing, so it doesn't wait
        run: () =>
          Fenmyr.gitKeepMine({ root, branch, account: account(place) })
            .then(() => say(`Your version is on ${branch}, on GitHub too ✦`, 6000))
            .then(() => catchUp(place))
            .catch(failed),
      },
      {
        label: 'Take GitHub’s version',
        cls: 'danger',
        held: () => stillBuildingIn(root, 'pull'),
        run: () =>
          Fenmyr.gitTakeTheirs({ root })
            .then((r): unknown =>
              r.kind === 'busy'
                ? hostBusy('pull')
                : r.kind === 'readFirst'
                  ? say(READ_FIRST, 6000)
                  : catchUp(place).then(() =>
                      redo
                        ? startBuild(redo.request, null, { synced: true, vibe: redo.vibe })
                        : say('This is GitHub’s version now ✦', 5000),
                    ),
            )
            .catch(failed),
      },
    ],
  );
}

// GitHub has boards from another computer that this one hasn't read in, and a pull would bring their copies in unread
const READ_FIRST = 'GitHub has board changes from another computer. They need reading in before a pull.';

// Pulls, and says how it went; true when the files are up to date, HELD when the host is still building there.
export async function pullNow(place: RepoPlace, redo: Redo | null = null) {
  try {
    const r = await Fenmyr.gitPull({ root: place.root, account: account(place) });
    if (r.kind === 'busy') return hostBusy('pull');
    if (r.kind === 'readFirst') {
      say(READ_FIRST, 6000);
      return false;
    }
    if (r.kind === 'conflict') {
      clash(place, r.files, redo);
      return false;
    }
    say('Pulled. This is the latest from GitHub ✦', 4000);
    await catchUp(place);
    return true;
  } catch (e) {
    failed(e);
    return false;
  }
}

// Before Myra builds: when GitHub has commits this computer doesn't, she asks to pull them first.
export async function beforeBuild(place: RepoPlace | null, redo: Redo, go: () => Promise<void> | void): Promise<void> {
  const s = await fetchNow(place);
  if (!place || !s?.behind) return go();
  const n = s.behind === 1 ? '1 commit' : `${s.behind} commits`;
  askGit(
    `GitHub has ${n} this computer doesn't have. Pull them before I start?`,
    'Someone changed this repo somewhere else. Pulling first means I build on the latest version instead of an old one.',
    [
      {
        label: 'Pull first',
        cls: 'next',
        // asked before a build began
        held: () => stillBuildingIn(place.root, 'pull'),
        run: () => pullNow(place, redo).then(r => (r === true ? go() : r)),
      },
      { label: 'Build anyway', quiet: true, run: go },
    ],
  );
}
