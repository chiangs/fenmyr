import { type Edit, editBoard } from '../../shared/boardEdits.ts';
import { syncBoardTags } from '../../shared/boardTags.ts';
import { shareStrings } from '../../shared/changes.ts';
import type { Board, CardOf } from '../../shared/model.ts';
import { keepOrder } from '../../shared/orderOnBoard.ts';
import { assertBoardInvariants } from './assertBoard.ts';
import { messageOf } from './base.ts';
import { $ } from './dom.ts';
import { appState, session } from './state.ts';

/** What a save tells the areas that draw from the board. `now` is a saveNow(): a change that moves no card, with no
 *  layout pass and no undo step. */
export type Saved = { now: boolean };

// The areas that react to a change, each added by its own init function. This module, which every change passes
// through, imports none of them, so it stays out of their import cycles. They run in the order their inits run; none
// reads what another does (each draws, or queues work for later).
const onSaved: ((s: Saved) => void)[] = [];
const onWritten: (() => void)[] = [];

/** Calls `fn` after every save() and saveNow(), before the board is written. For an area's init function. */
export function whenSaved(fn: (s: Saved) => void) {
  onSaved.push(fn);
}

/** Calls `fn` each time a write of a board lands. For an area's init function. */
export function whenWritten(fn: () => void) {
  onWritten.push(fn);
}

// The kanban layout save() runs on the board before it is written and before its undo step, set by cards/kanban.ts at
// start-up before any step can save. A slot, not a list: it has to run at its place in save(), ahead of cleanNumbers.
let layout = () => {};
export function layoutOnSave(fn: () => void) {
  layout = fn;
}

// ---------- undo / redo: a snapshot of the board after each change settles ----------
// Each step holds the edits from another computer that had landed when it was taken (`mark`, a place in `landed`). Undo
// and Redo put a step back with the ones that landed since, so they move only this computer's own changes (#518).
type Step = { st: string; mark: number };
let past: Step[] = [];
let future: Step[] = [];
let landed: Edit[] = [];
const top = () => past[past.length - 1]?.st;
const step = (st: string): Step => ({ st, mark: landed.length });
// the parts of a board a step holds; another computer's edit to anything else, such as the name, is never undone here
const IN_STEP = new Set(['cards', 'wires', 'tray', 'trayWires', 'palette']);
let restoring = false;
let visitStep: string | undefined;
// The item + add put on a checklist, whose words undo as one step with it. The item is found by its id, since another
// computer's edits put new objects on the board. `h` and `userH` are the card's before it grew for the item, `mine` is the
// step the item has on top, `typed` says the next save is of its words, and `others` that a save since the last step was not.
type Adding = {
  card: string;
  item: string;
  h: number;
  userH: number | undefined;
  mine: string | undefined;
  typed: boolean;
  others: boolean;
};
let adding: Adding | null = null;
let revision = 0;
export let snapT: ReturnType<typeof setTimeout> | undefined;

type Checklist = CardOf<'checklist'>;
const cardAdding = () =>
  session.board.cards.find((c): c is Checklist => c.id === adding?.card && c.type === 'checklist');
const noWords = () =>
  !cardAdding()
    ?.items?.find(i => i.id === adding?.item)
    ?.t.trim();

// the card as it is without the item, at the height it had
const withoutItem = (c: Checklist, { item, h, userH }: Adding): Checklist => ({
  ...c,
  h,
  userH,
  items: c.items?.filter(i => i.id !== item),
});

// a step taken for another change while the item has no words is of the board without it
function cardsNow() {
  const now = adding,
    c = now && noWords() ? cardAdding() : undefined;
  return now && c ? session.board.cards.map(k => (k === c ? withoutItem(c, now) : k)) : session.board.cards;
}

const stateOf = () =>
  JSON.stringify({
    cards: cardsNow(),
    wires: session.board.wires,
    tray: session.board.tray,
    trayWires: session.board.trayWires,
    palette: session.board.palette,
  });

export function remember() {
  if (restoring || !session.board) return;
  if (!cardAdding()) adding = null;
  if (adding && !adding.others) {
    if (adding.mine !== undefined && top() === adding.mine) past.pop();
    adding.mine = undefined;
    if (noWords()) return;
  }
  const st = stateOf(),
    fresh = top() !== st;
  if (fresh) {
    past.push(step(st));
    if (past.length > 80) past.shift();
    future = [];
  }
  if (adding) {
    adding.mine = fresh && !adding.others ? st : undefined;
    adding.others = false;
  }
}

/** An item with the id `item` is about to be added to a checklist and typed into. Adding it and all its words, however far
 *  apart, undo as one step, and with no words there is none. A change from elsewhere meanwhile keeps a step of its own, and
 *  the words typed after it are the next. */
export function startAdding(c: Checklist, item: string) {
  adding = null;
  remember();
  adding = { card: c.id, item, h: c.h, userH: c.userH, mine: undefined, typed: true, others: false };
}

/** Says that the next save is of words typed into the item. */
export function typedAdding() {
  if (adding) adding.typed = true;
}

/** The typing is over: its step is taken, and the next change is one of its own. True when the item had no words and is
 *  gone, and `c` has the height it had before: fitting it again could leave a change of its own. */
export function endAdding(c: Checklist) {
  if (adding?.card !== c.id) return false;
  remember();
  const gone = noWords();
  if (gone) {
    c.h = adding.h;
    if (adding.userH === undefined) delete c.userH;
  }
  adding = null;
  return gone;
}

/** Makes one change of a dropdown visit. All of a visit's changes, however far apart, undo as one step, the one on top
 *  that each rewrites. A change from elsewhere meanwhile, a Delete or Myra's, takes its own step after it, and the
 *  visit's next change starts a step of its own. `first` starts a new visit. */
export function visitChange(first: boolean, change: () => void) {
  clearTimeout(snapT);
  remember(); // the board before this change, with any change from elsewhere still waiting for its step
  if (first) visitStep = undefined;
  change();
  const st = stateOf();
  if (visitStep !== undefined && top() === visitStep) past.pop();
  visitStep = top() === st ? undefined : st; // a value typed back to where it was leaves no step
  remember();
}

/** Takes the last step back off, so the next change joins it: a star placed from the Wireframe row and the glyph then
 *  picked for it undo as one. */
export function joinLast() {
  clearTimeout(snapT);
  remember();
  if (past.length > 1) past.pop();
}

export function resetHistory() {
  landed = [];
  past = session.board ? [step(stateOf())] : [];
  future = [];
}

/** Forgets the board being left: its steps, and the step still waiting to be taken, which would otherwise be taken of
 *  the next board. Takes no step of its own, so an undo before resetHistory gives the next board its first finds nothing. */
export function dropHistory() {
  clearTimeout(snapT);
  snapT = undefined;
  past = [];
  future = [];
  landed = [];
  visitStep = undefined;
  adding = null;
}

/** Another computer's edits land on the open board. They are no step of their own: the change this computer was making is
 *  taken as its step first, and every step back and forward takes the edits when it is put back. `redraw` runs once the
 *  board holds them, before the save. */
export function takeEdits(edits: readonly Edit[], redraw: () => void) {
  if (!session.board || !edits.length) return;
  clearTimeout(snapT);
  remember();
  Object.assign(session.board, editBoard(session.board, edits));
  landed = [...landed, ...edits.filter(e => e.path[0] !== 'board' || IN_STEP.has(e.path[1] ?? ''))];
  const now = past.pop();
  if (now) past.push(step(stateOf()));
  visitStep = undefined;
  redraw();
  save();
}

/** Lays the board out again for a change that is not one to the board, such as another card style. It is no step of its own:
 *  the change this computer was making is taken as its step first, and that step then holds the new layout. */
export function layoutAgain(redraw: () => void) {
  if (!session.board || appState.drag) return; // a drag lays the board out when it lands
  clearTimeout(snapT);
  remember();
  redraw();
  if (past.pop()) past.push(step(stateOf()));
  visitStep = undefined;
}

/** Puts the board back a step (-1) or forward one (1) and saves it. `redraw` runs once the board holds that step, before
 *  the save. False when there is no step that way. */
export function restoreStep(dir: -1 | 1, redraw: () => void) {
  clearTimeout(snapT);
  remember(); // catch the very latest change first
  adding = null;
  if (dir < 0 ? past.length < 2 : !future.length) return false;
  const moved = dir < 0 ? past.pop() : future.pop();
  if (moved === undefined) return true;
  (dir < 0 ? future : past).push(moved);
  const to = past[past.length - 1],
    st = editBoard(JSON.parse(to?.st ?? '{}'), landed.slice(to?.mark ?? landed.length));
  shareStrings(st, session.board);
  restoring = true;
  Object.assign(session.board, st);
  if (!st.trayWires) delete session.board.trayWires;
  session.sel.clear();
  session.selWire = null;
  redraw();
  save();
  // the step as it is now, with what landed since it was taken and as a kanban's cards are drawn today: heights kept from
  // another card style would read as a change of this computer's own, and Undo would only ever take that back
  if (to) past[past.length - 1] = step(stateOf());
  restoring = false;
  return true;
}

// every card keeps real numbers for its place and size (a bad one would break saving)
function cleanNumbers() {
  session.board.cards.forEach(c => {
    if (!Number.isFinite(c.x)) c.x = 0;
    if (!Number.isFinite(c.y)) c.y = 0;
    if (!Number.isFinite(c.w) || c.w <= 0) c.w = 200;
    if (!Number.isFinite(c.h) || c.h <= 0) c.h = 100;
    if (c.r != null && !Number.isFinite(c.r)) c.r = 0;
    if (c.rot != null && !Number.isFinite(c.rot)) c.rot = 0;
  });
}

/** Goes up by one on every save, so something drawn from the board can tell it changed. */
export const boardRevision = () => revision;

export function save() {
  // before the count goes up, so that write holds only the changes made before this one
  void writeLeftBoard();
  revision++;
  if (session.board) assertBoardInvariants(session.board);
  for (const fn of onSaved) fn({ now: false });
  if (!appState.drag && session.board) {
    layout();
    cleanNumbers();
    syncBoardTags(session.board);
  }
  // a move's new keys are part of the move, so Undo and Myra's changes see them with it, not as a change of their own
  if (session.board) keepOrder(session.board);
  const board = session.board;
  if (adding) {
    adding.others ||= !adding.typed;
    adding.typed = false;
  }
  if (!restoring) {
    clearTimeout(snapT);
    // the step is of the board this change was made on: once another is open, its steps are gone (resetHistory)
    snapT = setTimeout(() => {
      if (session.board === board) remember();
    }, 350);
  }
  // each write to the bar, even of the same word, restyles the page, and a note's keys come here one by one
  const saved = $('saved');
  if (saved.textContent !== 'saving…') saved.textContent = 'saving…';
  if (saved.classList.contains('failed')) saved.classList.remove('failed');
  clearTimeout(appState.saveT);
  waiting = board;
  appState.saveT = setTimeout(writeWaiting, 400);
}

const FIRST_RETRY = 2000;
const LAST_RETRY = 30000;
// The boards whose last write failed, each with the timer that tries again. A board stays here until a write of it lands,
// so closing it or opening another one doesn't drop its change.
const failing = new Map<Board, { timer: ReturnType<typeof setTimeout>; wait: number }>();
let failure = '';

// What a test reads (window.__fenmyr.saves) to know its change is on disk. `changes` counts every save() and saveNow(). A
// write takes the count it began at, so `written` is the last change a finished write holds, and a change made after a
// test's mark is written once `written` reaches the `changes` of that moment. `writes` counts the writes that finished.
let written = 0;
let writes = 0;
export const saveCounts = () => ({
  changes: revision,
  written,
  writes,
  pending: revision > written,
  failing: failing.size > 0,
});

function showSaved() {
  const el = $('saved');
  const failed = failing.size > 0;
  el.classList.toggle('failed', failed);
  el.dataset.tip = failed ? failure : '';
  // a change made while this was written is still to come, and "saved" waits for the write that has it
  el.textContent = failed ? "Couldn't save" : appState.saveT === undefined ? 'saved' : 'saving…';
}

// The board the waiting write is for, taken when save() was called, so a board opened before its timer ends is not
// written in its place and the change still lands on the board it was made on.
let waiting: Board | undefined;

function writeWaiting() {
  appState.saveT = undefined;
  const board = waiting;
  waiting = undefined;
  return board ? writeBoard(board, true) : Promise.resolve();
}

/** Writes now a waiting change to a board that is no longer the open one. openBoard calls it while it still holds the
 *  board it left, so a change landing in that board's file afterwards (boardWrites.ts) is not overwritten by it. */
export function writeLeftBoard(): Promise<void> {
  if (!waiting || waiting === session.board) return Promise.resolve();
  clearTimeout(appState.saveT);
  return writeWaiting();
}

/** Stops a waiting or failed write of a board being deleted, so neither can write it back. */
export function forgetFailedSave(id: string) {
  if (waiting?.id === id) {
    clearTimeout(appState.saveT);
    appState.saveT = undefined;
    waiting = undefined;
  }
  for (const [b, f] of failing)
    if (b.id === id) {
      clearTimeout(f.timer);
      failing.delete(b);
    }
  showSaved();
}

// `holds`: the write takes every change asked for so far, so `written` may move up to it. A retry of a closed board's
// write does not.
async function writeBoard(board: Board, holds: boolean) {
  const began = revision,
    counts = holds || board === session.board;
  const earlier = failing.get(board);
  // this write has every change the pending retry would
  if (earlier) clearTimeout(earlier.timer);
  if (board === session.board) board.view = session.view;
  try {
    await Fenmyr.save(board);
  } catch (e) {
    const wait = earlier ? Math.min(earlier.wait * 2, LAST_RETRY) : FIRST_RETRY;
    failure = messageOf(e);
    failing.set(board, { timer: setTimeout(() => writeBoard(board, false), wait), wait });
    showSaved();
    return;
  }
  failing.delete(board);
  writes++;
  if (counts) written = Math.max(written, began);
  showSaved();
  for (const fn of onWritten) fn();
}

/** Writes the board now, taking the place of a save still waiting. For a change that moves no card: no layout pass and
 *  no undo step. */
export async function saveNow() {
  if (!session.board) return;
  const left = writeLeftBoard();
  revision++;
  for (const fn of onSaved) fn({ now: true });
  clearTimeout(appState.saveT);
  appState.saveT = undefined;
  waiting = undefined;
  await Promise.all([left, writeBoard(session.board, true)]);
}

/** For the window closing: writes what a save still waiting, or a write that failed, holds. A board with neither is not
 *  written again. */
export async function saveBeforeClose() {
  if (appState.saveT !== undefined || failing.has(session.board)) await saveNow();
}
