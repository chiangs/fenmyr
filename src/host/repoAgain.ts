// What a repo holds when a project is linked to it, and the commit to merge from when it is linked again (#1373). After an
// unlink the boards go on changing here and on GitHub, so the first read after a link merges from a commit whose boards
// this computer is known to have had. A new clone is at GitHub's own commit, which says nothing of that.
import path from 'node:path';
import type { RepoHolds } from '../shared/ops.ts';
import { BOARD_HOME } from '../shared/repos.ts';
import { idOf, isAncestor, isCopy, list, readAll, text, theirsOf } from './gitRead.ts';
import { readCommits } from './repoReadAt.ts';
import { isRecord, readJSONKeeping } from './util.ts';

const stringOr = (v: unknown) => (typeof v === 'string' ? v : null);

// null when there is no such commit, or no repo
async function copiesAt(root: string, at: string) {
  if ((await text(root, ['rev-parse', '--verify', '-q', at])) === null) return null;
  return (await list(root, ['ls-tree', '-r', '--name-only', '-z', at, '--', BOARD_HOME.boards])).filter(isCopy);
}

/** The boards the repo's last commit holds, by id. */
export const boardsAtHead = async (root: string) => ((await copiesAt(root, 'HEAD')) ?? []).map(idOf);

type Held = RepoHolds['boards'][number];
async function heldAt(root: string, at: string | null) {
  const files = at ? await copiesAt(root, at) : null,
    boards = new Map<string, Held>(),
    folders = new Set<string>();
  if (!files) return { boards, folders, gone: new Set<string>(), project: false };
  const [project, ...read] = await readAll(
    root,
    [BOARD_HOME.project, ...files].map(file => ({ at, file })),
  );
  for (const [i, f] of files.entries()) {
    const board = read[i],
      { folder, parent } = isRecord(board) ? board : {},
      id = idOf(f);
    boards.set(id, { id, folder: stringOr(folder), parent: stringOr(parent) });
  }
  for (const f of isRecord(project) && Array.isArray(project.folders) ? project.folders : [])
    if (isRecord(f) && typeof f.id === 'string' && f.kind !== 'notSynced') folders.add(f.id);
  return { boards, folders, gone: goneIn(project), project: isRecord(project) };
}

/** The boards and folders the repo holds, and how the boards sit. The working tree won't do, since an unlink clears it, so
 *  this is what a pull would leave: what this branch and GitHub's both have, as GitHub has it, and what one has added
 *  since they met. What GitHub has taken out since is out. What this branch lacks is out only when its project file says
 *  so, since a commit made while the project was unlinked lacks every board, and nobody chose that. A board taken out
 *  here and not committed yet is out too. A folder with no repo, or a repo with no commit, holds none. */
export async function heldIn(root: string): Promise<RepoHolds> {
  const theirs = await theirsOf(root),
    met = theirs && (await text(root, ['merge-base', 'HEAD', theirs]))?.trim(),
    here = await heldAt(root, 'HEAD'),
    there = theirs ? await heldAt(root, theirs) : here,
    was = await heldAt(root, met || null),
    stays = (k: 'boards' | 'folders', takenOut: (id: string) => boolean) => (id: string) =>
      !was[k].has(id) || (there[k].has(id) && (here[k].has(id) || !takenOut(id))),
    board = stays('boards', id => here.gone.has(id)),
    folder = stays('folders', () => here.project),
    out = new Set([...goneHere(root)].filter(id => !here.gone.has(id)));
  return {
    boards: [...new Map([...here.boards, ...there.boards]).values()].filter(b => board(b.id) && !out.has(b.id)),
    folders: [...new Set([...here.folders, ...there.folders])].filter(folder),
  };
}

const goneIn = (file: unknown) => new Set(isRecord(file) && isRecord(file.gone) ? Object.keys(file.gone) : []);

/** The boards this computer's own copy of the project file says were taken out here. */
export const goneHere = (root: string) => goneIn(readJSONKeeping(path.join(root, BOARD_HOME.project)));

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
