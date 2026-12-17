// Where a board lives (#518). A project linked to a repo keeps every board of its own there, except the boards in its one
// Not synced folder, which stay on this computer. Every other board is in Fenmyr's folder. Worked out from the folders
// whenever it's needed, never stored on a board, so a move is all it takes and nothing can disagree.
import type { Folder, Project } from './model.ts';

/** The fixed folder of a linked project whose boards aren't pushed to GitHub or read in on the other computers. */
export const NOT_SYNCED = 'Not synced';

type Library = { projects: readonly Project[]; folders: readonly Folder[] };
type Placed = { id: string; folder?: string | null; parent?: string | null };
export type Home = { kind: 'fenmyr' } | { kind: 'repo'; project: string; root: string };

const FENMYR: Home = { kind: 'fenmyr' };

const folderOf = (lib: Library, id: string | null | undefined) => (id ? lib.folders.find(f => f.id === id) : undefined);

// the folder and every folder it sits in, nearest first; a loop ends
function chain(lib: Library, id: string | null | undefined) {
  const out: Folder[] = [];
  for (let at = folderOf(lib, id); at && !out.includes(at); at = folderOf(lib, at.parent)) out.push(at);
  return out;
}

/** Whether a folder acts as its project's Not synced: marked, at the top, and in a project linked to a repo. Every rule
 *  for the folder asks this, so in a project with no repo the marked folder is an ordinary one, kept marked for when the
 *  project is linked. Given an id, the folder with it. */
export function actsNotSynced(lib: Library, folder: Folder | string | null | undefined) {
  const f = typeof folder === 'string' ? folderOf(lib, folder) : folder;
  return !!f && f.kind === 'notSynced' && !f.parent && !!lib.projects.find(p => p.id === f.project)?.repo;
}

/** Whether the folder is a Not synced folder or sits inside one. */
export const inNotSynced = (lib: Library, id: string | null | undefined) =>
  chain(lib, id).some(f => actsNotSynced(lib, f));

/** Where the boards of a folder live. A prototyping folder's are always in the repo, since its code is. */
export function folderHome(lib: Library, id: string | null | undefined): Home {
  const up = chain(lib, id),
    project = lib.projects.find(p => p.id === up[0]?.project);
  if (!project?.repo) return FENMYR;
  // the nearest of the two decides, though placement keeps a prototyping folder out of Not synced
  const decides = up.find(f => f.kind === 'prototyping' || actsNotSynced(lib, f));
  if (decides && decides.kind !== 'prototyping') return FENMYR;
  return { kind: 'repo', project: project.id, root: project.repo.path };
}

/** Where a board lives: where the outermost board it sits inside does. A parent that is gone leaves it at the top, as
 *  the library shows it. */
export function homeOf(lib: Library, boards: readonly Placed[], id: string): Home {
  const outer = outermost(boards, id);
  return outer ? folderHome(lib, outer.folder) : FENMYR;
}

// the board a board sits inside, and the one that sits in, up to the one at the top
function outermost(boards: readonly Placed[], id: string) {
  const byId = (x: string | null | undefined) => (x ? boards.find(b => b.id === x) : undefined),
    seen = new Set<string>();
  let outer = byId(id);
  for (let up = outer; up && !seen.has(up.id); up = byId(up.parent)) {
    seen.add(up.id);
    outer = up;
  }
  return outer;
}

/** The project a board is in, through the board at the top of the ones it sits inside; null for a board in none. */
export const projectOf = (lib: Library, boards: readonly Placed[], id: string) =>
  chain(lib, outermost(boards, id)?.folder)[0]?.project ?? null;

/** Whether a board lives in this project's repo. */
export const inRepoOf = (lib: Library, boards: readonly Placed[], id: string, project: string) => {
  const home = homeOf(lib, boards, id);
  return home.kind === 'repo' && home.project === project;
};

/** The project's Not synced folder, if it has one. */
export const notSyncedOf = (folders: readonly Folder[], project: string) =>
  folders.find(f => f.project === project && f.kind === 'notSynced' && !f.parent);

/** The linked projects that have no Not synced folder yet. */
export const lackingNotSynced = (lib: Library) => lib.projects.filter(p => p.repo && !notSyncedOf(lib.folders, p.id));

/** The person renamed or moved a marked folder, which only an ordinary one allows: it is then just their folder. */
export function dropMark(f: Folder) {
  if (f.kind === 'notSynced') delete f.kind;
}

/** Keeps the mark where it means something: on one folder at the top of each project. A mark inside another folder or
 *  outside any project is dropped. A second marked top folder, as a hand-made library could hold, goes inside the
 *  first, unmarked, so its boards stay off the repo. True when anything changed. */
export function settleNotSynced(lib: { projects: readonly Project[]; folders: Folder[] }) {
  let changed = false;
  const first = new Map<string, Folder>();
  for (const f of lib.folders) {
    if (f.kind !== 'notSynced') continue;
    const top = !f.parent && lib.projects.some(p => p.id === f.project) ? f.project : null,
      held = top ? first.get(top) : undefined;
    if (top && !held) {
      first.set(top, f);
      continue;
    }
    if (held) f.parent = held.id;
    dropMark(f);
    changed = true;
  }
  return changed;
}
