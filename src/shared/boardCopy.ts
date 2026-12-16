// The boards a project keeps in its repo, and what the repo holds of each (#518). A person ticks folders, not boards:
// a board is kept when the folder it sits in is, and a board inside a board goes where the outermost one does. The
// repo gets a copy, so the board itself never moves and unticking can't lose it. What is kept is worked out from the
// folders whenever it's needed, never stored on a board, so a move is all it takes and nothing can disagree.
import { STRIP, stripCards } from './fenmyrStrip.ts';
import type { BoardOrder, Folder, Project } from './model.ts';
import type { GitChange } from './ops/repo.ts';
import { BOARD_COPIES } from './repos.ts';
import { sharedBoard, sharedFolder } from './thisComputer.ts';

type Library = { projects: readonly Project[]; folders: readonly Folder[]; order?: BoardOrder };
type Placed = { id: string; folder?: string | null; parent?: string | null };

/** The project whose repo keeps this folder's boards, or null. A prototyping folder is always kept, since its code is
 *  in the repo; a folder with no tick of its own is as the folder it sits in, and a top folder starts unticked. */
export function keptIn(lib: Library, folderId: string | null | undefined): Project | null {
  const byId = (id: string | null | undefined) => (id ? lib.folders.find(f => f.id === id) : undefined),
    folder = byId(folderId),
    seen = new Set<string>();
  let kept = false;
  for (let at = folder; at && !seen.has(at.id); at = byId(at.parent)) {
    seen.add(at.id);
    if (at.kind === 'prototyping' || at.repo !== undefined) {
      kept = at.kind === 'prototyping' || at.repo === true;
      break;
    }
  }
  const project = kept ? lib.projects.find(p => p.id === folder?.project) : undefined;
  return project?.repo ? project : null;
}

/** The project whose repo keeps this board, from the folder of the board it sits in, outermost first. */
export function boardKeptIn(lib: Library, boards: readonly Placed[], id: string): Project | null {
  const byId = (x: string | null | undefined) => (x ? boards.find(b => b.id === x) : undefined),
    seen = new Set<string>();
  // a parent that is gone leaves the board at the top, as the library shows it
  let outer = byId(id);
  for (let up = outer; up && !seen.has(up.id); up = byId(up.parent)) {
    seen.add(up.id);
    outer = up;
  }
  return outer ? keptIn(lib, outer.folder) : null;
}

// The repo copy leaves out what an export leaves out only when asked: a vault note's own words, and a video's file. What
// an export always takes out because it names this computer, such as a prototype's code folder or a capture's commit,
// names this same repo here, so it stays; what is truly this computer's goes with sharedBoard.
const LEFT_OUT = STRIP.filter(r => r.from === 'card' && r.keep !== 'never');

/** What the repo holds of a stored board. */
export const boardCopy = (board: Record<string, unknown>) => stripCards(sharedBoard(board), LEFT_OUT);

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// an object's keys with id first and the rest by name, at every depth
const sorted = (_: string, v: unknown) =>
  isPlain(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a === 'id' ? -1 : b === 'id' ? 1 : a < b ? -1 : 1)))
    : v;

/** A copy as its file: the same bytes whenever the board is the same, however the app ordered its keys, and one field
 *  to a line, so a change to one card's title is one line in git's diff. */
export const copyText = (copy: Record<string, unknown>) => `${JSON.stringify(copy, sorted, 2)}\n`;

type Gone = 'unticked' | 'deleted';
export type ProjectFile = {
  v: 1;
  // the folders kept, as every computer has them; a parent that isn't kept is left out, so the folder is at the top
  folders: Record<string, unknown>[];
  order: BoardOrder;
  // the boards whose copy was taken out, and why: another computer keeps a board that was unticked and stops following
  // it, and asks before removing one that was deleted
  gone: Record<string, Gone>;
};

/** How a project's kept boards sit: its kept folders, their boards' order, and what left. */
export function projectFile(lib: Library, project: Project, gone: Readonly<Record<string, Gone>>): ProjectFile {
  const kept = lib.folders.filter(f => keptIn(lib, f.id)?.id === project.id),
    ids = new Set(kept.map(f => f.id));
  return {
    v: 1,
    folders: kept.map(f => {
      const { project: _project, ...rest } = sharedFolder(f);
      return { ...rest, parent: f.parent && ids.has(f.parent) ? f.parent : null };
    }),
    order: Object.fromEntries(
      kept.flatMap(f => {
        const boards = lib.order?.[f.id];
        return boards ? [[f.id, boards]] : [];
      }),
    ),
    gone: Object.fromEntries(Object.entries(gone).sort(([a], [b]) => (a < b ? -1 : 1))),
  };
}

/** The boards a commit would add to the repo, change there, and take out of it, by id, from what git says changed. */
export function boardsIn(changed: readonly GitChange[]) {
  const joining: string[] = [],
    changing: string[] = [],
    leaving: string[] = [],
    at = `${BOARD_COPIES.boards}/`;
  for (const c of changed) {
    const id = c.path.startsWith(at) && c.path.endsWith('.json') ? c.path.slice(at.length, -'.json'.length) : '';
    if (!id || id.includes('/')) continue;
    if (c.change === 'added' || c.change === 'untracked') joining.push(id);
    else if (c.change === 'deleted') leaving.push(id);
    else changing.push(id);
  }
  return { joining, changing, leaving };
}

/** How many boards a commit would add, change or take out. */
export function boardCount(changed: readonly GitChange[]) {
  const { joining, changing, leaving } = boardsIn(changed);
  return joining.length + changing.length + leaving.length;
}

/** Each computer makes its own prototyping folder when it links a project's repo, so reading in may bring a second. Every
 *  computer keeps the one whose id sorts first, so they agree without asking each other, and the others' boards move in. */
export function codeFolders(folders: readonly Folder[], project: string): { keep: string; drop: string[] } | null {
  const [keep, ...drop] = folders
    .filter(f => f.project === project && f.kind === 'prototyping')
    .map(f => f.id)
    .sort();
  return keep !== undefined && drop.length ? { keep, drop } : null;
}
