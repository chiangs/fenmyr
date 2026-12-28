// A board, a template and the library as they are written: what is true only while the app runs is left out, and what
// was set aside (newer.ts) goes back.
import { writtenFormat } from './boardFormat.ts';
import { isRecord } from './model.ts';
import { writtenBack } from './newer.ts';

// True only while the app runs. A video saved with `saving` would show "Saving…" forever after reopening.
// `rec` and `paused` stay: reopening a board finds an interrupted recording by them.
const RUNNING_ONLY = ['count', 'starting', 'saving', 'pct', 'camErr', 'camRest', 'loading', 'cropEdit'];
// A collection's `count` is a choice to show how many cards are inside, and is kept. On a recording it is the 3-2-1.
const ON_COLLECTION = RUNNING_ONLY.filter(k => k !== 'count');

function storedCardOnly(card: object): object {
  // a placeholder goes back as it was read, with the id and the place and size it has now
  const original = Reflect.get(card, 'original');
  if (Reflect.get(card, 'type') === 'unknown' && isRecord(original)) {
    const [id, x, y, w, h] = ['id', 'x', 'y', 'w', 'h'].map(k => Reflect.get(card, k));
    return { ...original, id, x, y, w, h };
  }
  const drop = Reflect.get(card, 'type') === 'collection' ? ON_COLLECTION : RUNNING_ONLY;
  if (!drop.some(k => k in card)) return card;
  const copy = { ...card };
  for (const k of drop) Reflect.deleteProperty(copy, k);
  return copy;
}

const storedCard = (card: object) => writtenBack(storedCardOnly(card));
type Stored = { cards?: object[]; tray?: object[]; wires?: object[]; trayWires?: object[]; proto?: object; v?: number };
export function storedBoard<T extends Stored>(board: T): T & { v: number } {
  return {
    ...board,
    v: writtenFormat(board),
    cards: board.cards?.map(storedCard),
    tray: board.tray?.map(storedCard),
    wires: board.wires?.map(writtenBack),
    trayWires: board.trayWires?.map(writtenBack),
    ...(board.proto ? { proto: writtenBack(board.proto) } : {}),
  };
}

/** The library as it is written: values set aside go back, and fields of the file `was` that this build doesn't know stay. */
export function storedLibrary(lib: unknown, was: unknown): unknown {
  // a library from before projects is a list of folders, and goes as it is
  if (!isRecord(lib) || Array.isArray(lib)) return lib;
  const list = (x: unknown) => (Array.isArray(x) ? x.map(f => (isRecord(f) ? writtenBack(f) : f)) : x);
  return {
    ...(isRecord(was) && !Array.isArray(was) ? was : {}),
    ...lib,
    projects: list(lib.projects),
    folders: Array.isArray(lib.folders) ? lib.folders.map(storedFolder) : lib.folders,
  };
}

// The Not synced mark twice over: as its kind, and as a field of its own that an older build keeps (parseLibrary).
function storedFolder(f: unknown): unknown {
  const back = isRecord(f) ? writtenBack(f) : f;
  if (!isRecord(back)) return back;
  const { notSynced: _copy, ...out } = back;
  return out.kind === 'notSynced' ? { ...out, notSynced: true } : out;
}
