// A repo board's file changed by another program while the page has the board (#518): a git pull, checkout or stash in a
// terminal. For the boards it read or wrote last, Fenmyr keeps the shared part the page's version is built on. A save of
// one whose file changed since merges what changed there into what the page sent (boardMerge.ts), as a read in does, so
// it never writes over the other program's change, and it goes on merging until the page has taken that change in
// (src/web/repo/outside.ts). Where both changed the same thing the page's stands and the file's is kept as a clash.
import path from 'node:path';
import { boardCopy } from '../shared/boardCopy.ts';
import { mergeBoards } from '../shared/boardMerge.ts';
import { type KeptClash, keepsAll, readClashes, withClashes } from '../shared/clashes.ts';
import { changedSince, stamp, writeBoardFile } from './boardPlaces.ts';
import { isRecord, readJSONKeeping } from './util.ts';

type Board = Record<string, unknown>;
// copy: the shared part the page's version is built on; at: the file's stamp when that was so; behind: the file holds a
// change the page hasn't taken in; clashes: those a merge here found, which go on the board until the page's has them
type Known = { copy: Board; at: string; behind: boolean; clashes: KeptClash[] };
const known = new Map<string, Known>();
// files changed from outside before Fenmyr knew what the page's version of them is built on
const unknown = new Set<string>();
// the open board and those before it; a board left with a write still to make is written as the next one opens
const KEEP = 16;

// tells the page a board it may have open is behind its file
let tell: (id: string) => void = () => {};
/** Sets what hears that a board's file now holds what the page's version lacks: a change from outside, or a clash with
 *  one, that a save merged in before the watcher told the page. */
export const whenBehind = (fn: (id: string) => void) => {
  tell = fn;
};

function keep(file: string, k: Known) {
  known.delete(file);
  known.set(file, k);
  for (const [old, was] of known) {
    if (known.size <= KEEP) break;
    // one the page is still behind on stays, whatever else is read
    if (!was.behind && !was.clashes.length) known.delete(old);
  }
}

/** The watcher heard that a repo board's file changed from outside. */
export function heardOutside(file: string) {
  const k = known.get(file);
  if (k) k.behind = true;
  else unknown.add(file);
}

/** A repo board's file was read for the page as `board`. Unless the page's version is still behind a change from outside,
 *  what was read is what it is built on now. */
export function readFrom(file: string, board: Board) {
  const k = known.get(file),
    at = stamp(file);
  if (k && (k.behind || k.at !== at)) {
    k.behind = true;
    return;
  }
  unknown.delete(file);
  keep(file, { copy: boardCopy(board), at, behind: false, clashes: k?.clashes ?? [] });
}

// The board to write for what the page sent: itself, or merged with what changed in the file from outside.
function toWrite(
  file: string,
  board: Board,
  k: Known | undefined,
): { out: Board; behind: boolean; found: KeptClash[] } {
  const outside = k ? k.behind || k.at !== stamp(file) : unknown.has(file) || changedSince(file);
  if (!outside) return { out: board, behind: false, found: [] };
  const disk = readJSONKeeping(file);
  // a file taken away or that can't be read is written whole again
  if (!isRecord(disk)) return { out: board, behind: false, found: [] };
  // with no version known to both, the page's stands and the file's is kept as a clash
  const m = mergeBoards(k?.copy ?? null, board, disk),
    when = Date.now();
  return { out: m.board ?? board, behind: m.taken.length > 0, found: m.clashes.map(c => ({ ...c, when })) };
}

/** Writes a board the page sent to its file in a repo, merged with what changed in it from outside. Answers with what the
 *  repo holds. */
export function writeRepoBoard(file: string, board: Board): Board | null {
  const k = known.get(file),
    { out, behind, found } = toWrite(file, board, k),
    own = readClashes(board.clashes),
    pending = withClashes(found, k?.clashes ?? []),
    clashes = keepsAll(own, pending) ? [] : pending,
    written = writeBoardFile(file, clashes.length ? { ...out, clashes: withClashes(own, clashes) } : out);
  unknown.delete(file);
  // the page is told once, as its version falls behind
  if ((behind || clashes.length > 0) && !(k && (k.behind || k.clashes.length > 0))) tell(path.basename(file, '.json'));
  keep(file, {
    copy: out === board && written ? written : boardCopy(board),
    at: stamp(file),
    behind,
    clashes,
  });
  return written;
}
