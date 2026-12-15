// Keeps the copies of the boards a project keeps in its repo in step with the boards themselves (#518, boardCopy.ts):
// a board in a ticked folder has its copy in fenmyr/boards/, the pictures it holds in fenmyr/media/, and
// fenmyr/project.json says how they sit and which copies left. Kept up to date as boards save, so git's status, the
// bar and a commit see a changed board as a changed file. Nothing here commits or pushes, and nothing here may fail a
// board's own save: a repo folder that is missing or can't be written is logged and tried again on the next change.
import fs from 'node:fs';
import path from 'node:path';
import { boardCopy, boardKeptIn, copyText, type ProjectFile, projectFile } from '../shared/boardCopy.ts';
import { mediaUsed } from '../shared/fenmyrStrip.ts';
import { type Project, parseLibrary } from '../shared/model.ts';
import { BOARD_COPIES, boardFile, mediaFile } from '../shared/repos.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import P from './paths.ts';
import { readAt } from './repoReadAt.ts';
import * as storage from './storage.ts';
import { isRecord, readJSONKeeping } from './util.ts';

type Gone = ProjectFile['gone'];
type Board = { id: string; folder: string | null; parent: string | null };
type Library = ReturnType<typeof parseLibrary>;

// Saves come with each key typed, so a project's copies are brought in step a moment after the last one.
const WAIT_MS = 1500;
// by project id: the boards to look at, or every board
const due = new Map<string, Set<string> | 'all'>();
let timer: ReturnType<typeof setTimeout> | undefined;

const linked = (lib: Library) => lib.projects.filter(p => p.repo);

function later(project: string, ids: Set<string> | 'all') {
  const had = due.get(project);
  due.set(project, ids === 'all' || had === 'all' ? 'all' : new Set([...(had ?? []), ...ids]));
  clearTimeout(timer);
  timer = setTimeout(flushCopies, WAIT_MS);
}

/** A board was saved or removed: its copy is written, or taken out of every repo that holds one. */
export function boardChanged(id: string) {
  for (const p of linked(parseLibrary(storage.folders()))) later(p.id, new Set([id]));
}

/** The folders, their ticks or a project's repo changed: every linked project is looked at whole. */
export function libraryChanged() {
  for (const p of linked(parseLibrary(storage.folders()))) later(p.id, 'all');
}

/** Brings every project waiting in step now: before git is asked what changed, and before a commit. */
export function flushCopies() {
  clearTimeout(timer);
  timer = undefined;
  if (!due.size) return;
  const lib = parseLibrary(storage.folders()),
    boards: Board[] = storage.list();
  for (const [id, which] of due) {
    const project = lib.projects.find(p => p.id === id);
    try {
      if (project?.repo) keepInStep(project, project.repo.path, lib, boards, which);
    } catch (e) {
      log('board-copies-not-written', { project: id, ...thrownFields(e) });
    }
  }
  due.clear();
}

const write = (file: string, text: string) => {
  let had: string | null = null;
  try {
    had = fs.readFileSync(file, 'utf8');
    // ignores on purpose: a file that isn't there yet is written
  } catch {}
  if (had === text) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

const copiesIn = (root: string) => {
  try {
    return fs
      .readdirSync(path.join(root, BOARD_COPIES.boards))
      .filter(f => f.endsWith('.json'))
      .map(f => f.slice(0, -'.json'.length));
  } catch {
    return [];
  }
};

function goneIn(root: string): Gone {
  const file = readJSONKeeping(path.join(root, BOARD_COPIES.project)),
    gone = isRecord(file) && isRecord(file.gone) ? file.gone : {};
  return Object.fromEntries(
    Object.entries(gone).flatMap(([id, why]) => (why === 'unticked' || why === 'deleted' ? [[id, why]] : [])),
  );
}

// a board and the boards inside it, which go where it goes
function withInside(ids: ReadonlySet<string>, boards: readonly Board[]) {
  const parentOf = new Map(boards.map(b => [b.id, b.parent])),
    inside = (id: string) => {
      const seen = new Set<string>();
      for (let at: string | null | undefined = id; at && !seen.has(at); at = parentOf.get(at)) {
        if (ids.has(at)) return true;
        seen.add(at);
      }
      return false;
    };
  return new Set([...ids, ...boards.filter(b => inside(b.id)).map(b => b.id)]);
}

function keepInStep(project: Project, root: string, lib: Library, boards: Board[], which: Set<string> | 'all') {
  // a repo that is gone gets no folders made where it was
  if (!fs.existsSync(root)) return;
  // Until this computer has read the repo in, a copy of a board it doesn't have, and a folder it doesn't know, are another
  // computer's: they stay as they are, unless a change here names the board.
  const read = readAt(root) !== undefined,
    kept = new Set(boards.filter(b => boardKeptIn(lib, boards, b.id)?.id === project.id).map(b => b.id)),
    present = new Set(copiesIn(root)),
    gone = goneIn(root),
    ids = which === 'all' ? new Set([...kept, ...present]) : withInside(which, boards);
  for (const id of ids) {
    const file = path.join(root, boardFile(id));
    if (kept.has(id)) {
      // loaded as Fenmyr opens a board, so a picture from before #518 is a file before the repo ever holds it
      const board = storage.load(id);
      if (!board) continue;
      const copy = boardCopy({ ...board });
      write(file, copyText(copy));
      for (const name of mediaUsed([copy])) {
        const to = path.join(root, mediaFile(name));
        if (!fs.existsSync(to) && fs.existsSync(path.join(P.mediaDir, name))) {
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.copyFileSync(path.join(P.mediaDir, name), to);
        }
      }
      delete gone[id];
    } else if (present.has(id) && (which !== 'all' || read || boards.some(b => b.id === id))) {
      fs.rmSync(file, { force: true });
      present.delete(id);
      gone[id] = boards.some(b => b.id === id) ? 'unticked' : 'deleted';
    }
  }
  sweepMedia(root, which === 'all' || [...ids].some(id => !kept.has(id)));
  const keepsAnything = kept.size > 0 || Object.keys(gone).length > 0;
  if (keepsAnything || fs.existsSync(path.join(root, BOARD_COPIES.project))) {
    const mine = projectFile(lib, project, gone),
      file = read ? mine : keepingOthers(root, mine, lib);
    write(path.join(root, BOARD_COPIES.project), `${JSON.stringify(file, null, 2)}\n`);
  }
}

// The project file as this computer writes it, with what the file in the repo says of folders this computer doesn't know.
function keepingOthers(root: string, mine: ProjectFile, lib: Library): ProjectFile {
  const had = readJSONKeeping(path.join(root, BOARD_COPIES.project));
  if (!isRecord(had) || !Array.isArray(had.folders)) return mine;
  const known = new Set(lib.folders.map(f => f.id)),
    others = had.folders.filter(f => isRecord(f) && typeof f.id === 'string' && !known.has(f.id)),
    ids = new Set(others.map(f => (isRecord(f) ? String(f.id) : ''))),
    order = isRecord(had.order) ? had.order : {};
  return {
    ...mine,
    folders: [...mine.folders, ...others.filter(isRecord)],
    order: {
      ...mine.order,
      ...Object.fromEntries(
        Object.entries(order).flatMap(([id, list]) =>
          ids.has(id) && Array.isArray(list) ? [[id, list.filter(x => typeof x === 'string')]] : [],
        ),
      ),
    },
  };
}

// a picture no copy holds any more leaves the repo's media folder; only looked at when a copy left or all were
function sweepMedia(root: string, needed: boolean) {
  if (!needed) return;
  const dir = path.join(root, BOARD_COPIES.media);
  if (!fs.existsSync(dir)) return;
  const copies = copiesIn(root).flatMap(id => {
      const copy = readJSONKeeping(path.join(root, boardFile(id)));
      return isRecord(copy) ? [copy] : [];
    }),
    used = new Set(mediaUsed(copies));
  for (const name of fs.readdirSync(dir)) if (!used.has(name)) fs.rmSync(path.join(dir, name), { force: true });
}
