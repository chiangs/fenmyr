// What a repo holds when a project is linked to it, and the commit to merge from when it is linked again (#1373). After an
// unlink the boards go on changing here and on GitHub, so the first read after a link merges from a commit whose boards
// this computer is known to have had. A new clone is at GitHub's own commit, which says nothing of that.
import path from 'node:path';
import type { RepoHolds } from '../shared/ops.ts';
import { BOARD_HOME } from '../shared/repos.ts';
import { idOf, isAncestor, isCopy, list, readAll, text } from './gitRead.ts';
import { readCommits } from './repoReadAt.ts';
import { isRecord, readJSONKeeping } from './util.ts';

const stringOr = (v: unknown) => (typeof v === 'string' ? v : null);

// what is read of a repo: its last commit, and GitHub's branch as last fetched, which a pull brings in. The working tree
// won't do, since an unlink clears it.
const PLACES = ['HEAD', '@{u}'] as const;

async function copiesAt(root: string, at: (typeof PLACES)[number]) {
  if ((await text(root, ['rev-parse', '--verify', '-q', at])) === null) return [];
  return (await list(root, ['ls-tree', '-r', '--name-only', '-z', at, '--', BOARD_HOME.boards])).filter(isCopy);
}

/** The boards the repo's last commit holds, by id. */
export const boardsAtHead = async (root: string) => (await copiesAt(root, 'HEAD')).map(idOf);

/** The boards and folders the repo holds, here and on GitHub, and how the boards sit: as GitHub has them where both do. A
 *  board taken out here since the last commit isn't one, since the person chose that. A folder with no repo, or a repo
 *  with no commit, holds none. */
export async function heldIn(root: string): Promise<RepoHolds> {
  const boards = new Map<string, RepoHolds['boards'][number]>(),
    folders = new Set<string>(),
    gone = goneHere(root);
  for (const at of PLACES) {
    const files = await copiesAt(root, at);
    if (!files.length) continue;
    const [project, ...read] = await readAll(
      root,
      [BOARD_HOME.project, ...files].map(file => ({ at, file })),
    );
    for (const [i, f] of files.entries()) {
      const board = read[i],
        { folder, parent } = isRecord(board) ? board : {},
        id = idOf(f);
      if (!gone.has(id)) boards.set(id, { id, folder: stringOr(folder), parent: stringOr(parent) });
    }
    for (const f of isRecord(project) && Array.isArray(project.folders) ? project.folders : [])
      if (isRecord(f) && typeof f.id === 'string' && f.kind !== 'notSynced') folders.add(f.id);
  }
  return { boards: [...boards.values()], folders: [...folders] };
}

/** The boards this computer's own copy of the project file says were taken out here. */
export function goneHere(root: string): Set<string> {
  const file = readJSONKeeping(path.join(root, BOARD_HOME.project));
  return new Set(isRecord(file) && isRecord(file.gone) ? Object.keys(file.gone) : []);
}

/** The newest commit in GitHub's history that this computer has read boards at, for whichever folder, or null. */
export async function lastShared(root: string, theirs: string): Promise<string | null> {
  let newest: string | null = null;
  for (const c of readCommits())
    if ((await isAncestor(root, c, theirs)) && (!newest || (await isAncestor(root, newest, c)))) newest = c;
  return newest;
}

/** A project file as the last both had, without the folders this computer lacks. They were deleted here while the project
 *  had no repo, which says nothing of the repo, so they come back as new ones do. */
export function withoutUnknown(file: unknown, known: ReadonlySet<string>): unknown {
  if (!isRecord(file) || !Array.isArray(file.folders)) return null;
  const order = isRecord(file.order) ? file.order : {};
  return {
    ...file,
    folders: file.folders.filter(f => isRecord(f) && typeof f.id === 'string' && known.has(f.id)),
    order: Object.fromEntries(Object.entries(order).filter(([id]) => known.has(id))),
  };
}
