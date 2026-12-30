// What a repo holds when a project is linked to it, and the commit to merge from when it is linked again (#1373). After an
// unlink the boards go on changing here and on GitHub, so the first read after a link merges from a commit whose boards
// this computer is known to have had. A new clone is at GitHub's own commit, which says nothing of that.
import type { RepoHolds } from '../shared/ops.ts';
import { BOARD_HOME } from '../shared/repos.ts';
import { idOf, isAncestor, isCopy, list, readAll, text } from './gitRead.ts';
import { readCommits } from './repoReadAt.ts';
import { isRecord } from './util.ts';

const stringOr = (v: unknown) => (typeof v === 'string' ? v : null);

// HEAD's copies of the project's boards. The working tree won't do, since an unlink clears it.
async function copiesAtHead(root: string) {
  if ((await text(root, ['rev-parse', '--verify', '-q', 'HEAD'])) === null) return [];
  return (await list(root, ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', BOARD_HOME.boards])).filter(isCopy);
}

/** The boards the repo's last commit holds, by id. */
export const boardsAtHead = async (root: string) => (await copiesAtHead(root)).map(idOf);

/** The boards and folders the repo's last commit holds, and how the boards sit. A folder with no repo, or a repo with no
 *  commit, holds none. */
export async function heldAtHead(root: string): Promise<RepoHolds> {
  const files = await copiesAtHead(root);
  if (!files.length) return { boards: [], folders: [] };
  const [project, ...boards] = await readAll(
      root,
      [BOARD_HOME.project, ...files].map(file => ({ at: 'HEAD', file })),
    ),
    folders = isRecord(project) && Array.isArray(project.folders) ? project.folders.filter(isRecord) : [];
  return {
    boards: files.map((f, i) => {
      const board = boards[i],
        { folder, parent } = isRecord(board) ? board : {};
      return { id: idOf(f), folder: stringOr(folder), parent: stringOr(parent) };
    }),
    folders: folders.flatMap(f => (typeof f.id === 'string' && f.kind !== 'notSynced' ? [f.id] : [])),
  };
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
