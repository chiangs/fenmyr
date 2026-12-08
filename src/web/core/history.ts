import { check } from '../../shared/boardInvariants.ts';
import { shareStrings } from '../../shared/changes.ts';
import type { Board, Card } from '../../shared/model.ts';
import { type Bounds, fit, toWorld } from '../canvas/handles.ts';
import { renderAll } from '../canvas/render.ts';
import { layoutAll } from '../cards/kanban.ts';
import { endEdit } from '../edit/editing.ts';
import { dueIndex } from '../features/due.ts';
import { syncBoardTags } from '../features/tags.ts';
import { refreshBoardsAfterSave } from '../library/rowMenu.ts';
import { freeOf } from '../myra/chatRules.ts';
import { chatOverBoard } from '../myra/chatWindow.ts';
import { say } from '../myra/say.ts';
import { guidesSaved } from '../myra/seesStrip.ts';
import { nudgeSaved } from '../myra/vibeNudge.ts';
import { layersSoon } from '../panels/layers.ts';
import { nudge } from '../ui/away.ts';
import { cardEl } from '../ui/dom.ts';
import { renderPalette } from '../ui/palette.ts';
import { WF } from '../wireframe/wireframes.ts';
import { messageOf } from './base.ts';
import { $, stage } from './dom.ts';
import { appState, session } from './state.ts';

// ---------- undo / redo: a snapshot of the board after each change settles ----------
let past: string[] = [];
let future: string[] = [];
let restoring = false;
let visitStep: string | undefined;
let revision = 0;
export let snapT: ReturnType<typeof setTimeout> | undefined;

const stateOf = () =>
  JSON.stringify({
    cards: session.board.cards,
    wires: session.board.wires,
    tray: session.board.tray,
    trayWires: session.board.trayWires,
    palette: session.board.palette,
  });

export function remember() {
  if (restoring || !session.board) return;
  const st = stateOf();
  if (past[past.length - 1] !== st) {
    past.push(st);
    if (past.length > 80) past.shift();
    future = [];
  }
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
  if (visitStep !== undefined && past[past.length - 1] === visitStep) past.pop();
  visitStep = past[past.length - 1] === st ? undefined : st; // a value typed back to where it was leaves no step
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
  past = session.board ? [stateOf()] : [];
  future = [];
}

/** Forgets the board being left: its steps, and the step still waiting to be taken, which would otherwise be taken of
 *  the next board. Takes no step of its own, so an undo before resetHistory gives the next board its first finds nothing. */
export function dropHistory() {
  clearTimeout(snapT);
  snapT = undefined;
  past = [];
  future = [];
  visitStep = undefined;
}

export function travel(dir: -1 | 1) {
  clearTimeout(snapT);
  remember(); // catch the very latest change first
  if (dir < 0 ? past.length < 2 : !future.length)
    return say(dir < 0 ? 'Nothing left to undo' : 'Nothing to redo', 1800);
  const moved = dir < 0 ? past.pop() : future.pop();
  if (moved === undefined) return;
  (dir < 0 ? future : past).push(moved);
  const st = JSON.parse(past[past.length - 1] ?? '{}');
  shareStrings(st, session.board);
  restoring = true;
  Object.assign(session.board, st);
  if (!st.trayWires) delete session.board.trayWires;
  session.sel.clear();
  session.selWire = null;
  endEdit();
  renderAll();
  renderPalette();
  save();
  restoring = false;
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

// Only a test run looks: a save that leaves a wire, kid, column or screen link naming a card that isn't there fails the
// page, so the path that left it is found where it happens. The throw is queued so the save itself still finishes.
function assertBoardInvariants() {
  if (!window.fenmyrHost?.test || !session.board) return;
  const found = check(session.board);
  if (found.length)
    queueMicrotask(() => {
      throw new Error(`The board broke an invariant on save: ${JSON.stringify(found)}`);
    });
}

export function save() {
  // before the count goes up, so that write holds only the changes made before this one
  void writeLeftBoard();
  revision++;
  // whatever the bars and overlays draw from the board may have changed with it, card or not
  nudge();
  assertBoardInvariants();
  // the strip under the chat names the board's own rules and design, which every change to the board passes through here
  guidesSaved();
  nudgeSaved();
  if (!appState.drag && session.board) {
    layoutAll();
    cleanNumbers();
    syncBoardTags();
  }
  const board = session.board;
  if (!restoring) {
    clearTimeout(snapT);
    // the step is of the board this change was made on: once another is open, its steps are gone (resetHistory)
    snapT = setTimeout(() => {
      if (session.board === board) remember();
    }, 350);
  }
  if (!appState.drag) layersSoon();
  $('saved').textContent = 'saving…';
  $('saved').classList.remove('failed');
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
  el.title = failed ? failure : '';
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
  dueIndex();
  void refreshBoardsAfterSave();
}

/** Writes the board now, taking the place of a save still waiting. For a change that moves no card: no layout pass and
 *  no undo step. */
export async function saveNow() {
  if (!session.board) return;
  const left = writeLeftBoard();
  revision++;
  nudge();
  guidesSaved();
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

/** Glides to show these beside the open chat, unless they're in view already. True when it glides. */
export function bringIntoView(bs: readonly Bounds[]) {
  const r = stage.getBoundingClientRect(),
    free = freeOf({ l: r.left + 270, t: r.top + 60, r: r.right - 260, b: r.bottom - 110 }, chatOverBoard()),
    a = toWorld(free.l, free.t),
    b = toWorld(free.r, free.b);
  const inView =
    bs.every(c => c.x >= a.x && c.y >= a.y && c.x + c.w <= b.x && c.y + c.h <= b.y) && session.view.z > 0.45;
  if (!inView) fit(bs, 140, 1);
  return !inView;
}

// after Myra works: glide to what she made (unless it's already in view) and let it glow for a moment
export function showWhatMyraMade(made: Card[]) {
  const cs = [...new Set(made)].filter(c => session.board.cards.includes(c));
  if (!cs.length) return;
  const inView = !bringIntoView(cs);
  const glow = cs.filter(c => !WF.includes(c.type) || c.type === 'screen' || !c.onFrame); // whole screens glow, not every word on them
  setTimeout(
    () =>
      glow.forEach(c => {
        const el = cardEl(c.id);
        if (!el) return;
        el.classList.remove('just-made');
        void el.offsetWidth;
        el.classList.add('just-made');
        setTimeout(() => el.classList.remove('just-made'), 1900);
      }),
    inView ? 0 : 450,
  );
}
