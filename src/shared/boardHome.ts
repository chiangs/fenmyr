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

/** Whether the folder is a Not synced folder or sits inside one. */
export const inNotSynced = (lib: Library, id: string | null | undefined) =>
  chain(lib, id).some(f => f.kind === 'notSynced');

/** Where the boards of a folder live. A prototyping folder's are always in the repo, since its code is. */
export function folderHome(lib: Library, id: string | null | undefined): Home {
  const up = chain(lib, id),
    project = lib.projects.find(p => p.id === up[0]?.project);
  if (!project?.repo) return FENMYR;
  // the nearest of the two decides, though placement keeps a prototyping folder out of Not synced
  const decides = up.find(f => f.kind === 'prototyping' || f.kind === 'notSynced');
  if (decides?.kind === 'notSynced') return FENMYR;
  return { kind: 'repo', project: project.id, root: project.repo.path };
}

/** Where a board lives: where the outermost board it sits inside does. A parent that is gone leaves it at the top, as
 *  the library shows it. */
export function homeOf(lib: Library, boards: readonly Placed[], id: string): Home {
  const byId = (x: string | null | undefined) => (x ? boards.find(b => b.id === x) : undefined),
    seen = new Set<string>();
  let outer = byId(id);
  for (let up = outer; up && !seen.has(up.id); up = byId(up.parent)) {
    seen.add(up.id);
    outer = up;
  }
  return outer ? folderHome(lib, outer.folder) : FENMYR;
}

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
