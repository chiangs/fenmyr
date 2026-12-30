// Before a project is linked to a repo that holds its boards already (#1371): the ones that are in Not synced here would
// leave the repo with the link, and GitHub at the next push, so the person is asked first. While the project had no repo,
// Not synced was an ordinary folder, and moving a board there said nothing of the repo.
import { inNotSynced, inRepoOf, projectOf } from '../../shared/boardHome.ts';
import type { Folder, Project } from '../../shared/model.ts';
import type { RepoHolds } from '../../shared/ops.ts';
import { githubOf } from '../../shared/repos.ts';
import { appState } from '../core/state.ts';
import type { Repo, Step } from './linkScreens.ts';
import { activeAccount } from './publicRepo.ts';

// the library as it is once the project is linked
const linkedTo = (p: Project, root: string) => ({
  folders: appState.folders,
  projects: appState.projects.map(x => (x.id === p.id ? { ...x, repo: { path: root } } : x)),
});

/** How many of the project's boards go in the repo once it is linked: every one outside Not synced. */
export const boardsGoing = (p: Project) => {
  const lib = linkedTo(p, '/');
  return appState.boardList.filter(b => inRepoOf(lib, appState.boardList, b.id, p.id)).length;
};

// The boards the link would take out of the repo: top, the ones no other of them holds; inside, how many more sit in
// those, on this computer or only on GitHub. brings: how many boards the repo never had sit in those, so keeping them puts
// those in it too. folders: those in Not synced with a board of the repo's that isn't here, which can't be named or moved.
function leaving(p: Project, root: string, holds: RepoHolds) {
  const lib = linkedTo(p, root),
    { boardList } = appState,
    here = new Map(boardList.map(b => [b.id, b])),
    held = new Map(holds.boards.map(b => [b.id, b])),
    out = new Set(
      holds.boards.flatMap(({ id }) =>
        here.has(id) && projectOf(lib, boardList, id) === p.id && !inRepoOf(lib, boardList, id, p.id) ? [id] : [],
      ),
    );
  // the boards a board sits in, nearest first: by the library for one that is here, and by the repo for one that isn't
  const around = (id: string) => {
    const known = (x: string | null | undefined) => (x ? (here.get(x) ?? held.get(x)) : undefined),
      ids: string[] = [];
    for (let up = known(known(id)?.parent); up && up.id !== id && !ids.includes(up.id); up = known(up.parent))
      ids.push(up.id);
    return ids;
  };
  // a board that isn't here goes with the board here that holds it, and otherwise its folder decides
  const strange = holds.boards.filter(b => !here.has(b.id) && !around(b.id).some(id => here.has(id))),
    stuck = new Set(strange.map(b => held.get(around(b.id).at(-1) ?? b.id)?.folder).filter(f => inNotSynced(lib, f))),
    top = [...out].filter(id => !around(id).some(up => out.has(up))),
    within = (id: string) => around(id).some(up => out.has(up));
  return {
    folders: appState.folders.filter(f => stuck.has(f.id)).map(f => f.name),
    top: top.flatMap(id => here.get(id) ?? []),
    inside: out.size - top.length + holds.boards.filter(b => !here.has(b.id) && within(b.id)).length,
    brings: boardList.filter(b => !held.has(b.id) && within(b.id)).length,
  };
}

// Where the repo's boards and folders are, when some are in another project or in none. The link would take those out of
// the repo, since a board is in one project, so it isn't made. A board that isn't here yet goes where its folder is.
function elsewhere(p: Project, holds: RepoHolds) {
  const boards = new Set(holds.boards.map(b => b.id)),
    here = new Set(appState.boardList.map(b => b.id)),
    folders = new Set([...holds.folders, ...holds.boards.filter(b => !here.has(b.id)).map(b => b.folder)]),
    owners = new Set([
      ...appState.folders.filter(f => folders.has(f.id)).map(f => f.project ?? null),
      ...appState.boardList.filter(b => boards.has(b.id)).map(b => projectOf(appState, appState.boardList, b.id)),
    ]);
  owners.delete(p.id);
  const projects = appState.projects.filter(x => owners.has(x.id)).map(x => x.name);
  return owners.size ? { projects, loose: projects.length < owners.size } : null;
}

// What GitHub has now, so an old folder is asked about and read in as a new copy is. Out of reach, what was last fetched
// is all there is to go by.
async function fetchFirst(repo: Repo, asking: () => void) {
  const origin = repo.remotes.find(x => x.name === 'origin');
  if (!origin) return;
  asking();
  const account = githubOf(origin.url) ? await activeAccount() : '';
  await Fenmyr.gitFetch({ root: repo.root, account, quiet: true }).catch(() => null);
}

/** What these steps need of the dialog they run in, and of the library. */
type Dialog = {
  show: (s: Step) => void;
  /** Whether the person still has the dialog open. */
  open: () => boolean;
  project: () => Project;
  link: (r: Repo) => unknown;
  moveBoard: (id: string, folder: string) => Promise<unknown>;
  firstFolder: (p: Project) => Promise<Folder>;
  refresh: () => Promise<unknown>;
};

export function leaveSteps({ show, open, project, link, moveBoard, firstFolder, refresh }: Dialog) {
  let keep: { root: string; holds: RepoHolds } | null = null;

  // The folder a board stays in the repo in: the one the repo has it in, when the project still has that outside Not
  // synced, and otherwise the project's first ordinary one, made if there is none.
  const folderFor = async (root: string, was: string | null | undefined) => {
    const p = project(),
      lib = linkedTo(p, root),
      own = appState.folders.filter(f => f.project === p.id && !inNotSynced(lib, f.id)),
      same = own.find(f => f.id === was) ?? own.find(f => !f.kind && !f.parent);
    return (same ?? (await firstFolder(p))).id;
  };

  /** Goes on to link, unless boards would leave the repo: then the person is asked, or told what to move first. */
  const askLeaving = async (repo: Repo) => {
    keep = null;
    const p = project();
    if (p.repo?.path === repo.root) return link(repo);
    // closing the dialog while GitHub is asked links nothing; closed before that, while a copy came in, it goes on
    const watched = open();
    await fetchFirst(repo, () => show({ kind: 'asking' }));
    const holds = await Fenmyr.repoHolds({ root: repo.root }),
      away = elsewhere(p, holds);
    if (watched && !open()) return;
    if (away) return show({ kind: 'elsewhere', ...away });
    const { folders, top, inside, brings } = leaving(p, repo.root, holds);
    if (folders.length) return show({ kind: 'heldBack', folders });
    if (!top.length) return link(repo);
    return show({ kind: 'leaving', repo, holds, boards: top.map(b => b.name), inside, brings });
  };

  /** What the person answered. Nothing moves until the link, since the question about a public repo may come first. */
  const answerLeaving = (s: Extract<Step, { kind: 'leaving' }>, stay: boolean) => {
    keep = stay ? { root: s.repo.root, holds: s.holds } : null;
    return link(s.repo);
  };

  /** Just before the link: the boards to keep in the repo go where their home is the repo. */
  const keepThem = async () => {
    if (!keep) return;
    const { root, holds } = keep;
    for (const b of leaving(project(), root, holds).top) {
      const was = holds.boards.find(h => h.id === b.id)?.folder;
      await moveBoard(b.id, await folderFor(root, was));
    }
    await refresh();
    // the board's own rules may have kept it where it was, and a link would then take it out after all
    if (leaving(project(), root, holds).top.length)
      throw new Error(
        'Not every board could be moved out of Not synced, so the project isn’t linked. Move them, then link again.',
      );
    keep = null;
  };

  /** How many boards the answer sends to the repo besides the ones that go anyway, for the public-repo question. */
  const keeping = () => {
    if (!keep) return 0;
    const { top, inside, brings } = leaving(project(), keep.root, keep.holds);
    return top.length + inside + brings;
  };

  return { askLeaving, answerLeaving, keepThem, keeping };
}
