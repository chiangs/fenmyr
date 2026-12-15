// "Keep in the repo" in a folder's row menu (#518): the tick that puts a folder's boards in its project's repo
// (boardCopy.ts says which are kept). Ticking a folder whose repo may be public asks first, since Push would put its
// boards where anyone can read them; unticking says what it can't take back. A prototyping folder is always kept.
import { keptIn } from '../../shared/boardCopy.ts';
import { appState } from '../core/state.ts';
import { esc } from '../ui/dom.ts';
import type { Kind, Thing } from './rowMenu.ts';

// saving the library and saying so come from the menu, which has both, so this module stays out of their import cycle
type Done = { save: () => Promise<unknown>; say: (text: string, ms: number) => void };

const LOCKED = 'A prototyping folder’s code is in the repo, so its boards always are.';

function placeOf(kind: Kind, obj: Thing) {
  const folder = kind === 'folder' ? appState.folders.find(f => f.id === obj.id) : undefined,
    project = folder && appState.projects.find(p => p.id === folder.project);
  if (!folder || !project?.repo || !Fenmyr.native) return null;
  const lib = { projects: appState.projects, folders: appState.folders, order: appState.boardOrder };
  return { folder, project, kept: keptIn(lib, folder.id) !== null };
}

/** The menu's line for a folder in a project with a repo, ticked when its boards are kept. */
export function repoTickMenu(kind: Kind, obj: Thing): string {
  const at = placeOf(kind, obj);
  if (!at) return '';
  if (at.folder.kind === 'prototyping')
    return `<button data-m="repoKeep" disabled title="${LOCKED}">✓ Kept in the repo</button>`;
  const label = at.kept ? '✓ Kept in the repo' : 'Keep in the repo';
  return `<button data-m="repoKeep">${label}</button>`;
}

function ask(m: HTMLElement, question: string, after: string, yes: string) {
  m.classList.add('confirm');
  const buttons = `<button data-m="repoKeepYes" class="solid">${yes}</button><button data-m="no">Cancel</button>`;
  m.innerHTML = `<p class="rm-q">${question}</p><p class="rm-sub">${after}</p><div>${buttons}</div>`;
}

async function setKept(m: HTMLElement, at: NonNullable<ReturnType<typeof placeOf>>, kept: boolean, done: Done) {
  m.remove();
  at.folder.repo = kept;
  await done.save();
  const name = at.folder.name;
  done.say(
    kept
      ? `“${name}” is kept in the repo. Its boards go in with your next commit.`
      : `“${name}” isn’t kept in the repo any more.`,
    4000,
  );
}

/** What a tap on the line does: null when the tap isn't this menu's. */
export const repoTickAction = (a: string, kind: Kind, obj: Thing, m: HTMLElement, done: Done) =>
  a === 'repoKeep' || a === 'repoKeepYes' ? tapped(a, kind, obj, m, done) : null;

async function tapped(a: string, kind: Kind, obj: Thing, m: HTMLElement, done: Done) {
  const at = placeOf(kind, obj);
  if (!at || at.folder.kind === 'prototyping') return m.remove();
  if (a === 'repoKeepYes') return setKept(m, at, !at.kept, done);
  const name = esc(at.folder.name);
  if (at.kept)
    return ask(
      m,
      `Stop keeping “${name}” in the repo?`,
      'Its boards come out of the repo at your next commit. They stay in Fenmyr, and earlier versions stay in the repo’s history, on GitHub too once pushed.',
      'Stop keeping it',
    );
  const github = at.project.repo?.github;
  if (!github) return setKept(m, at, true, done);
  const seen = await Fenmyr.ghRepoVisibility(github).catch(() => ({ kind: 'unknown' as const }));
  if (seen.kind === 'private') return setKept(m, at, true, done);
  const where = esc(`${github.owner}/${github.name}`),
    after =
      seen.kind === 'public'
        ? `Its boards go to ${where} on GitHub when you push, and that repo is public: anyone can read them.`
        : `Its boards go to ${where} on GitHub when you push. If that repo is public, anyone can read them.`;
  if (m.isConnected) ask(m, `Keep “${name}” in the repo?`, after, 'Keep in the repo');
}
