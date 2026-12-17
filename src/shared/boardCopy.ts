// What a linked project's repo holds of its boards (#518), the file each is written as, and how they sit. Which boards
// those are is boardHome.ts's to say.
import { folderHome } from './boardHome.ts';
import { STRIP, stripCards } from './fenmyrStrip.ts';
import type { BoardOrder, Folder, Project } from './model.ts';
import type { GitChange } from './ops/repo.ts';
import { BOARD_HOME } from './repos.ts';
import { sharedBoard, sharedFolder } from './thisComputer.ts';

type Library = { projects: readonly Project[]; folders: readonly Folder[]; order?: BoardOrder };

// The repo copy leaves out what an export leaves out only when asked: a vault note's own words, and a video's file. What
// an export always takes out because it names this computer, such as a prototype's code folder or a capture's commit,
// names this same repo here, so it stays; what is truly this computer's goes with sharedBoard.
const LEFT_OUT = STRIP.filter(r => r.from === 'card' && r.keep !== 'never');

/** What the repo holds of a stored board. */
export const boardCopy = (board: Record<string, unknown>) => stripCards(sharedBoard(board), LEFT_OUT);

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// an object's keys with id first and the rest by name
const inOrder = (v: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a === 'id' ? -1 : b === 'id' ? 1 : a < b ? -1 : 1)));
// the keys in that order at every depth; JSON can't hold NaN or infinity, so they are 0, as in every other board file
const sorted = (_: string, v: unknown) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  return isPlain(v) ? inOrder(v) : v;
};
// a value as the file has it, at the depth `pad` indents to; undefined for one JSON leaves out
const valueText = (v: unknown, pad: string): string | undefined =>
  JSON.stringify(v, sorted, 2)?.replaceAll('\n', `\n${pad}`);

/** A copy as its file: the same bytes whenever the board is the same, however the app ordered its keys, and one field
 *  to a line, so a change to one card's title is one line in git's diff. In pieces, a card or a field to each, so a big
 *  board's file, several times the size of its board, is written without ever being whole in memory. */
export function* copyParts(copy: Record<string, unknown>): Generator<string> {
  let none = true;
  yield '{';
  for (const [k, v] of Object.entries(inOrder(copy))) {
    const head = `${none ? '' : ','}\n  ${JSON.stringify(k)}: `;
    if (Array.isArray(v) && v.length) {
      yield `${head}[`;
      for (const [i, x] of v.entries()) yield `${i ? ',' : ''}\n    ${valueText(x, '    ') ?? 'null'}`;
      yield '\n  ]';
    } else {
      const text = valueText(v, '  ');
      if (text === undefined) continue;
      yield head + text;
    }
    none = false;
  }
  yield none ? '}\n' : '\n}\n';
}

/** A copy's file whole. */
export const copyText = (copy: Record<string, unknown>) => [...copyParts(copy)].join('');

type Gone = 'notSynced' | 'deleted';
/** The reasons a board's copy left the repo, from a file that may say anything. */
export const goneFrom = (x: Record<string, unknown>): Record<string, Gone> =>
  Object.fromEntries(Object.entries(x).flatMap(([k, v]) => (v === 'notSynced' || v === 'deleted' ? [[k, v]] : [])));
export type ProjectFile = {
  v: 1;
  // the folders in the repo, as every computer has them; a parent that isn't is left out, so the folder is at the top.
  // A Not synced folder and what it holds are this computer's alone, so they never appear.
  folders: Record<string, unknown>[];
  order: BoardOrder;
  // the boards whose copy was taken out, and why: another computer moves a board that went into Not synced into its own
  // and stops following it, and asks before removing one that was deleted
  gone: Record<string, Gone>;
};

/** How a project's boards in its repo sit: their folders, their order, and what left. */
export function projectFile(lib: Library, project: Project, gone: Readonly<Record<string, Gone>>): ProjectFile {
  const kept = lib.folders.filter(f => {
      const home = folderHome(lib, f.id);
      return home.kind === 'repo' && home.project === project.id;
    }),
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
    at = `${BOARD_HOME.boards}/`;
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
