import type { Board } from '../../shared/model.ts';
import { protoSlug } from '../../shared/repos.ts';
import { appState, session } from '../core/state.ts';
import { say } from '../myra/say.ts';
import { startBuild } from '../proto/build.ts';
import { hostBusy, stillBuildingIn } from '../proto/buildWait.ts';
import { renderCode } from '../proto/code.ts';
import { renderPreview } from '../proto/preview.ts';
import { askGit } from './askGit.ts';
import { placeOf, type RepoPlace } from './codeFolder.ts';
import { renderGitBar } from './gitbar.ts';

// Keeping a project's repo in step with GitHub: a fetch when a prototype opens, then every hour, and before Myra
// builds. Fetching only reads; pulling is asked for, and a clash never leaves files half-merged.
const HOUR = 60 * 60 * 1000;
let hourly: ReturnType<typeof setInterval> | undefined;

// read when it's used: the project may have been put on GitHub since the question was asked
const account = ({ project }: RepoPlace) =>
  appState.projects.find(p => p.id === project.id)?.repo?.github?.account ?? '';
const openPlace = () => (session.board ? placeOf(session.board) : null);
const failed = (e: unknown) => say(e instanceof Error ? e.message : String(e), 8000);

// the repo's files changed, so an open prototype of it is drawn again
async function catchUp({ root }: RepoPlace) {
  const here = openPlace();
  if (here?.root !== root) return;
  await Promise.all([renderGitBar(), here.proto && renderCode(here.proto), here.proto && renderPreview(here.proto)]);
}

async function fetchNow(place: RepoPlace | null) {
  if (!place) return null;
  const s = await Fenmyr.gitFetch({ root: place.root, account: account(place) }).catch(() => null);
  void renderGitBar();
  return s?.kind === 'repo' ? s : null;
}

export function startSync(b: Board) {
  clearInterval(hourly);
  if (b.kind !== 'prototype') return;
  void fetchNow(placeOf(b));
  hourly = setInterval(() => {
    if (session.board?.kind === 'prototype') void fetchNow(openPlace());
  }, HOUR);
}

// the request a pull put off, to make again once the person has taken GitHub's version
type Redo = { request: string; vibe?: { reading: string } };

function clash(place: RepoPlace, files: string[], redo: Redo | null) {
  const { root, project, proto } = place,
    work = proto ? `prototype/${proto.proto.dir.split('/').pop() ?? 'work'}` : `project/${protoSlug(project.name)}`,
    branch = `${work}-${new Date().toISOString().slice(0, 10)}`;
  askGit(
    `${files.join(', ')} changed both here and on GitHub, so git can't combine them. I've left everything as it was.`,
    'Keep your version on a new branch so nothing is lost, or take GitHub’s version and I’ll make my last change again on top of it.',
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

// Pulls, and says how it went; true when the files are up to date, HELD when the host is still building there.
export async function pullNow(place: RepoPlace, redo: Redo | null = null) {
  try {
    const r = await Fenmyr.gitPull({ root: place.root, account: account(place) });
    if (r.kind === 'busy') return hostBusy('pull');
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
