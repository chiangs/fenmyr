import type { Clash } from '../../shared/boardMerge.ts';
import type { Board } from '../../shared/model.ts';
import { protoSlug } from '../../shared/repos.ts';
import { appState, session } from '../core/state.ts';
import { homeAt } from '../library/home.ts';
import { whenLibraryRead } from '../library/nesting.ts';
import type { RunOn } from '../myra/runOn.ts';
import { say } from '../myra/say.ts';
import { startBuild } from '../proto/build.ts';
import { hostBusy, stillBuildingIn } from '../proto/buildWait.ts';
import { renderCode } from '../proto/code.ts';
import { renderPreview } from '../proto/preview.ts';
import { askGit } from './askGit.ts';
import { openPlace, type RepoPlace, wholeRepo } from './codeFolder.ts';
import { renderGitBar, repoChanged } from './gitbar.ts';
import { readNew } from './states.ts';

// Keeping a project's repo in step with GitHub: a fetch when the person comes into the project or back to the window, then
// every hour, and before Myra builds. Fetching only reads; pulling is asked for, and a clash never leaves files half-merged.
const HOUR = 60 * 60 * 1000;
// coming back to the window asks GitHub at most this often, since going between two windows can come back every second
const ASK_AGAIN = 60_000;
// long enough for a run of saves to be read as one, and short enough to look at once
const SAVED = 500;
// while the saves never pause that long, the bar is still no further behind than this
const SAVED_MOST = 3000;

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

// when each repo's last fetch ended, whether or not GitHub answered; Infinity while one is under way
const askedAt = new Map<string, number>();
// the last trouble with reading a repo's boards in that was said, so a fetch that runs by itself says it once
const told = new Map<string, string>();

/** quiet: it runs by itself, so it never asks for a sign-in, and says the same trouble once. */
export async function fetchNow(place: RepoPlace | null, quiet = false) {
  if (!place) return null;
  const { root } = place;
  askedAt.set(root, Number.POSITIVE_INFINITY);
  const s = await Fenmyr.gitFetch({ root, account: account(place), quiet }).catch(() => null);
  askedAt.set(root, Date.now());
  // what the other computer changed in the project's boards comes in before anything is shown or pulled
  if (s?.kind === 'repo')
    await readIn(wholeRepo(place.project)).then(
      () => told.delete(root),
      e => {
        const words = String(e);
        if (!quiet || told.get(root) !== words) failed(e);
        told.set(root, words);
      },
    );
  void repoChanged(root);
  return s?.kind === 'repo' ? s : null;
}

/** What one read did: boards changed, the other computer's edits that landed, and the clashes kept for review. */
export type ReadIn = { boards: number; taken: number; clashes: { board: string; clash: Clash }[] };

// Reading in what another computer put in the repo; readIn.ts sets it from its init, since it draws the library and the
// board and so can't be imported from here without a cycle.
let reader: (place: RepoPlace | null) => Promise<ReadIn | null> = () => Promise.resolve(null);
export const readsInWith = (read: typeof reader) => {
  reader = read;
};
/** Reads in what the other computer pushed for this project, before anything is shown or pulled. */
export const readIn = (place: RepoPlace | null) => reader(place);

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

// The person came back to the window, and the other computer may have pushed since. A repo that can't be reached says
// nothing, and is asked again the next time.
function cameBack() {
  const place = openPlace();
  if (place && Date.now() - (askedAt.get(place.root) ?? 0) >= ASK_AGAIN) void fetchNow(place, true);
}

// The library is read after each board that is saved, renamed or moved, and the repo has the change by then. The bar and
// the project's mark read it once the saves pause, one read at a time, since git can take a while in a big repo.
let savedT: ReturnType<typeof setTimeout> | undefined,
  // when the first save since the last read landed
  firstSaved = 0,
  reading = false,
  savedSince = false;
function readSoon() {
  clearTimeout(savedT);
  firstSaved ||= Date.now();
  savedT = setTimeout(() => void readSaved(), Math.max(0, Math.min(SAVED, firstSaved + SAVED_MOST - Date.now())));
}
async function readSaved(): Promise<void> {
  firstSaved = 0;
  savedSince = reading;
  if (reading) return;
  reading = true;
  await renderGitBar().finally(() => {
    reading = false;
  });
  // what was saved during that read may have come too late for it
  if (savedSince) return readSaved();
}

// The library was read: Home may show another level, a project may have been linked or unlinked, or the open board moved.
// While the same project is in view the same way, something in it may still have been saved.
function placeSettled() {
  const place = openPlace();
  if (keyOf(place) !== seen) entered(place, false);
  else if (place) readSoon();
}

// one at a time; a repo that can't be reached is tried again next time
async function fetchAll() {
  for (const project of [...appState.projects]) await fetchNow(wholeRepo(project), true);
}

/** The bar follows the project in view, and every hour GitHub is asked about every linked one. */
export function initSync() {
  whenLibraryRead(() => {
    placeSettled();
    readNew();
  });
  setInterval(() => void fetchAll(), HOUR);
  addEventListener('focus', cameBack);
}

// the request a pull put off, to make again once the person has taken GitHub's version
type Redo = { request: string; vibe?: { reading: string }; on?: RunOn };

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
                  ? readIn(wholeRepo(place.project)).then(() => say(READ_FIRST, 6000))
                  : catchUp(place).then(() =>
                      redo
                        ? startBuild(redo.request, null, { synced: true, vibe: redo.vibe, on: redo.on })
                        : say('This is GitHub’s version now ✦', 5000),
                    ),
            )
            .catch(failed),
      },
    ],
  );
}

// GitHub moved on again while the other computer's boards were being read in
const READ_FIRST = 'GitHub changed again while the other computer’s boards came in. Try once more.';

// Pulls, and says how it went; true when the files are up to date, HELD when the host is still building there.
export async function pullNow(place: RepoPlace, redo: Redo | null = null, again = false) {
  try {
    const r = await Fenmyr.gitPull({ root: place.root, account: account(place) });
    if (r.kind === 'busy') return hostBusy('pull');
    if (r.kind === 'readFirst') {
      // GitHub moved on with boards not yet read in: they are, then the pull is made again, once
      await readIn(wholeRepo(place.project));
      if (!again) return pullNow(place, redo, true);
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
