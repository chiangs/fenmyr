// Reading in what another computer put in a project's repo (#518): after each fetch, the boards whose copy changed there
// are merged into this computer's (boardMerge.ts) and saved, the open one in place through takeEdits so Undo keeps to this
// computer's own changes, and the project file's folders and order are merged into the library. A clash keeps this
// computer's side; reviewing it is a later step. Then the host records how far this computer has read.

import type { ProjectFile } from '../../shared/boardCopy.ts';
import { codeFolders, goneFrom, projectFile } from '../../shared/boardCopy.ts';
import { inRepoOf, notSyncedOf } from '../../shared/boardHome.ts';
import { type Clash, mergeBoards, mergeProject } from '../../shared/boardMerge.ts';
import { same } from '../../shared/changes.ts';
import { keepClashes, readClashes, withClashes } from '../../shared/clashes.ts';
import { type Folder, isRecord, type Project, parseBoard, type StoredBoard } from '../../shared/model.ts';
import { renderAll } from '../canvas/render.ts';
import { save, saveCounts, saveNow, takeEdits } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { refreshBoards } from '../library/rowMenu.ts';
import { giveNotSynced, saveLib } from '../library/tree.ts';
import { say } from '../myra/say.ts';
import { isTyping } from '../ui/dom.ts';
import { dragsDone } from '../ui/dragLoop.ts';
import { renderPalette } from '../ui/palette.ts';
import type { RepoPlace } from './codeFolder.ts';
import { readsInWith } from './sync.ts';

/** What one read did: boards changed, the other computer's edits that landed, and the clashes kept for review. */
type ReadIn = { boards: number; taken: number; clashes: { board: string; clash: Clash }[] };

const asBoard = (x: unknown): StoredBoard | null => (x === null ? null : parseBoard(x));
const asFile = (x: unknown): ProjectFile | null =>
  isRecord(x) && Array.isArray(x.folders) && isRecord(x.order) && isRecord(x.gone)
    ? {
        v: 1,
        folders: x.folders.filter(isRecord),
        order: Object.fromEntries(
          Object.entries(x.order).map(([k, v]) => [k, Array.isArray(v) ? v.filter(s => typeof s === 'string') : []]),
        ),
        gone: goneFrom(x.gone),
      }
    : null;

const lib = () => ({ projects: appState.projects, folders: appState.folders, order: appState.boardOrder });

// The project file's folders and order, merged, made this computer's library: a folder new there is made here with its
// id; what changed there is taken; what only this computer has stays. Not synced is each computer's own, so one never
// comes in. Gives the boards that move to another folder, by id.
function libraryFrom(project: Project, base: ProjectFile | null, theirs: ProjectFile): Map<string, string> {
  const ours = projectFile(lib(), project, {}),
    merged = mergeProject(base, ours, theirs).file,
    had = new Map(ours.folders.map(f => [String(f.id), f]));
  for (const f of merged.folders) {
    const id = String(f.id),
      here = appState.folders.find(x => x.id === id);
    if (f.kind === 'notSynced') continue;
    if (!here) {
      const made: Folder = { ...f, id, name: String(f.name ?? ''), project: project.id };
      appState.folders.push(made);
      continue;
    }
    for (const [k, v] of Object.entries(f)) if (k !== 'id' && !same(v, had.get(id)?.[k])) Reflect.set(here, k, v);
  }
  for (const [id, list] of Object.entries(merged.order)) {
    const only = (appState.boardOrder[id] ?? []).filter(b => !list.includes(b));
    appState.boardOrder[id] = [...list, ...only];
  }
  const moves = new Map<string, string>(),
    code = codeFolders(appState.folders, project.id);
  for (const gone of code?.drop ?? []) {
    if (!code) break;
    for (const b of appState.boardList) if (b.folder === gone) moves.set(b.id, code.keep);
    const order = appState.boardOrder;
    order[code.keep] = [...(order[code.keep] ?? []), ...(order[gone] ?? [])];
    delete order[gone];
    appState.folders = appState.folders.filter(x => x.id !== gone);
  }
  return moves;
}

// the project's Not synced folder, made if a read comes before the library has given it one
function notSyncedHere(project: Project) {
  giveNotSynced();
  return notSyncedOf(appState.folders, project.id)?.id;
}

const redraw = () => {
  renderAll();
  renderPalette();
};

// text on the board: a note, a card's name or a doc open over it
const boardText = (el: EventTarget | null) =>
  isTyping(el) && el instanceof Element && el.closest('#cards, #docview') !== null;

// Edits land on the open board between a person's gestures, never during one: drawing the board again would take a
// held card or the caret away. They wait for the drag to end and for the text to lose focus, and go on waiting when what
// ended the typing started more, as + add on a checklist does. An item left empty goes from the page as it loses focus,
// so it gets a blur and no focusout, and what the blur sets off is over by the next task. A window that lost its focus
// keeps an open doc's text active, and nobody is typing in it. True when there was typing to wait for.
async function handsOff() {
  await dragsDone();
  let typed = false;
  while (boardText(document.activeElement)) {
    typed = true;
    await new Promise<void>(done => {
      addEventListener('blur', () => setTimeout(done, 0), { capture: true, once: true });
    });
    await dragsDone();
    if (!document.hasFocus()) break;
  }
  return typed;
}

// A board read in: what the other computer changed is taken, and where both changed the same thing this computer's
// stands and the other's is kept on the board as a clash, for the person to look at. A board that left the repo there
// because it went into Not synced is no question: it stays, and goes into this computer's Not synced.
async function boardFrom(id: string, base: unknown, theirs: unknown, when: number, out: ReadIn, kept: boolean) {
  if (session.board?.id === id) await handsOff();
  const open = session.board?.id === id ? session.board : null,
    ours = open ?? (await Fenmyr.load(id).catch(() => null)),
    m = mergeBoards(asBoard(base), ours, asBoard(theirs));
  if (kept) m.clashes = m.clashes.filter(c => c.kind !== 'removedThere');
  out.clashes.push(...m.clashes.map(clash => ({ board: id, clash })));
  if (!m.taken.length && !m.clashes.length) return;
  if (m.taken.length) out.boards++;
  out.taken += m.taken.length;
  const clashes = m.clashes.length ? keepClashes(ours?.clashes, m.clashes, when) : ours?.clashes;
  if (open) {
    if (clashes) open.clashes = clashes;
    if (m.taken.length) takeEdits(m.taken, redraw);
    else save();
    return;
  }
  const merged = parseBoard(m.board);
  if (merged) await Fenmyr.save(clashes ? { ...merged, clashes } : merged);
}

// one read at a time for each repo: a fetch on coming in and the hourly one may meet
const reading = new Map<string, Promise<ReadIn | null>>();

/** A fetch reads in what the other computer changed in a project's repo since this computer last read it, and a change
 *  another program made to an open board's file comes in the same way. */
export const initReadIn = () => {
  readsInWith(readIn);
  window.__outsideEdits = outsideEdits;
};

// one change from outside taken in at a time
let outside = Promise.resolve();

// Another program changed the file of a board in a linked repo, such as git in a terminal. A closed board's file simply
// is the board. The open one's waiting edits are written first, which the host merges with the file (boardOutside.ts),
// and what that brought in lands as another computer's edits do, so Undo never takes it back out. Where both changed one
// thing, this computer's stands and the file's is kept as a clash.
function outsideEdits(data: unknown) {
  const ids = isRecord(data) && Array.isArray(data.outside) ? data.outside : [],
    id = session.board?.id;
  if (!id || !ids.includes(id)) return;
  outside = outside.then(() => takeOutside(id)).catch((e: unknown) => console.error(e));
}

async function takeOutside(id: string): Promise<void> {
  if (session.board?.id === id) await handsOff();
  const open = session.board;
  if (open?.id !== id) return;
  // what the host merges the file into, so what it brought is told apart from this computer's own edits
  const sent = structuredClone(open);
  await saveNow();
  if (saveCounts().failing || session.board !== open) return;
  const theirs = await Fenmyr.load(id).catch(() => null);
  // typing may have begun since, and the file may have changed again under it, so it is read again once that ends; the
  // host keeps the file's change in each save until then
  if (await handsOff()) return takeOutside(id);
  if (!theirs || session.board !== open) return;
  const m = mergeBoards(sent, open, theirs),
    kept = withClashes(open.clashes, readClashes(theirs.clashes) ?? []),
    clashes = m.clashes.length ? keepClashes(kept, m.clashes, Date.now()) : kept,
    more = clashes.length !== (open.clashes?.length ?? 0);
  if (more) open.clashes = clashes;
  if (m.taken.length) takeEdits(m.taken, redraw);
  else if (more) save();
}

function readIn(place: RepoPlace | null): Promise<ReadIn | null> {
  if (!place) return Promise.resolve(null);
  // a read that failed has said so; the next one starts from where the host last recorded
  const before = (reading.get(place.root) ?? Promise.resolve(null)).catch(() => null),
    next = before.then(() => readOnce(place));
  reading.set(place.root, next);
  return next;
}

async function readOnce({ root, project }: RepoPlace): Promise<ReadIn | null> {
  const r = await Fenmyr.repoIncoming({ root });
  if (r.kind === 'none') return null;
  const out: ReadIn = { boards: 0, taken: 0, clashes: [] },
    theirsFile = r.project ? asFile(r.project.theirs) : null;
  const moves = theirsFile
    ? libraryFrom(project, asFile(r.project?.base ?? null), theirsFile)
    : new Map<string, string>();
  const gone = theirsFile?.gone ?? {},
    // what this computer has in the project's repo, before anything is moved
    here = r.boards.filter(b => inRepoOf(lib(), appState.boardList, b.id, project.id));
  for (const b of r.boards) await boardFrom(b.id, b.base, b.theirs, r.when, out, gone[b.id] === 'notSynced');
  for (const b of here) {
    const into = b.theirs === null && gone[b.id] === 'notSynced' ? notSyncedHere(project) : undefined;
    if (into) moves.set(b.id, into);
  }
  for (const [id, folder] of moves) {
    if (session.board?.id === id)
      takeEdits([{ path: ['board', 'folder'], was: session.board.folder, now: folder }], redraw);
    else {
      const board = await Fenmyr.load(id).catch(() => null);
      if (board) await Fenmyr.save({ ...board, folder });
    }
  }
  if (theirsFile) await saveLib();
  await Fenmyr.repoReadIn({ root, commit: r.commit });
  await refreshBoards();
  if (out.boards || out.clashes.length) say(note(out), 6000);
  return out;
}

function note({ boards, clashes }: ReadIn) {
  const removed = clashes.filter(c => c.clash.kind === 'removedThere').length,
    clashed = clashes.length - removed,
    lines = [
      boards ? `I brought in what the other computer changed on ${boards === 1 ? '1 board' : `${boards} boards`}.` : '',
      clashed === 1 ? '1 change clashed with yours, so I kept yours for now.' : '',
      clashed > 1 ? `${clashed} changes clashed with yours, so I kept yours for now.` : '',
      removed === 1 ? 'The other computer took 1 board out of the project. I kept it here until you choose.' : '',
      removed > 1
        ? `The other computer took ${removed} boards out of the project. I kept them here until you choose.`
        : '',
    ];
  // her lines end on ✦ in place of the last full stop
  return `${lines.filter(Boolean).join(' ').replace(/\.$/, '')} ✦`;
}
