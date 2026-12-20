import { renderAll } from '../canvas/render.ts';
import { $ } from '../core/dom.ts';
import { resetHistory, saveNow, writeLeftBoard } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { dueIndex } from '../features/due.ts';
import { askToLeave } from '../media/leaveRecording.ts';
import { recordingsRunning } from '../media/recordings.ts';
import { leaveDraft, restoreDraft } from '../myra/chatDraft.ts';
import { renderChat } from '../myra/chatLog.ts';
import { chatOpen } from '../myra/chatWindow.ts';
import { nudgeBoardOpened } from '../myra/vibeNudge.ts';
import { showProto } from '../proto/layout.ts';
import { checkCode } from '../repo/codeFolder.ts';
import { askAboutCopy } from '../repo/copy.ts';
import { boardEntered } from '../repo/sync.ts';
import { renderPalette } from '../ui/palette.ts';
import { applyToolbar } from '../ui/toolbarConfig.ts';
import { refreshVaultNotes } from '../vault/notes.ts';
import { holdBoards } from './boardWrites.ts';
import { renderCrumbs } from './crumbs.ts';
import { miniCache } from './homeTiles.ts';
import { resetForBoard } from './resetForBoard.ts';
import { refreshBoards } from './rowMenu.ts';

// False only when the person chose to stay on the open board, because something on it records.
export async function openBoard(id: string): Promise<boolean> {
  if (recordingsRunning().length) {
    // loading it again would put new card objects under the recorders that hold the old ones
    if (session.board?.id === id) return true;
    const name = appState.boardList.find(b => b.id === id)?.name ?? 'the other board';
    if (!(await askToLeave({ type: 'open', name }))) return false;
  }
  // an edit still waiting to save belongs to the board you're leaving: save it first
  if (appState.saveT && session.board) await saveNow();
  // held until this is the open board. A change to it or to the board you're leaving waits until then, so it lands in
  // the open board or in a closed board's file, and a build that ends as you leave is announced like any other
  const release = await holdBoards(session.board ? [id, session.board.id] : [id]);
  try {
    await swapIn(id);
    // an edit made to the board you left while this one loaded is written to that board, before the hold on it ends
    await writeLeftBoard();
  } finally {
    release();
  }
  return true;
}

// what draws from the board that has just opened, each added by its own init function, so this module imports none of them
const onOpened: (() => void)[] = [];
/** Calls `fn` each time a board has opened. For an area's init function. */
export function whenOpened(fn: () => void) {
  onOpened.push(fn);
}

async function swapIn(id: string) {
  const b = await Fenmyr.load(id);
  if (!b) return;
  // the draft goes with the board you're leaving, words typed while this one loaded included
  await leaveDraft();
  // words typed while that saved still belong to this board. The call saves them before the board is swapped, with no await between.
  void leaveDraft();
  miniCache.clear();
  session.board = { name: '', cards: [], wires: [], tray: [], ...b };
  resetForBoard();
  restoreDraft();
  void checkCode(session.board);
  showProto(session.board);
  boardEntered(session.board);
  for (const fn of onOpened) fn();
  void askAboutCopy(session.board);
  session.board.palette = session.board.palette || [];
  setTimeout(resetHistory, 0);
  nudgeBoardOpened();
  session.view = { x: 160, y: 140, z: 1, ...b.view };
  renderPalette();
  session.board.cards.forEach(c => {
    if (c.type === 'voiceMemo' && c.rec) {
      c.rec = false;
      c.paused = false;
      if (!c.src) c.txNote = 'This recording got interrupted. Tap Replace to record again.';
    }
  });
  session.board.cards.forEach(c => {
    if (c.type === 'canvas' && c.board) {
      const kb = appState.boardList.find(x => x.id === c.board);
      if (kb && kb.name !== c.title) c.title = kb.name;
    }
  });
  const field = $('boardName');
  if (field instanceof HTMLInputElement) field.value = session.board.name;
  // the crumbs too, so the title is whole as the board opens: a new prototype fits its cards round it straight away
  renderCrumbs();
  renderAll();
  // drawn before openBoard() answers, so nobody finds the last board's chat beside this board's cards
  if (chatOpen()) renderChat();
  void refreshBoards();
  void refreshVaultNotes();
  applyToolbar();
  try {
    localStorage.setItem('fenmyr:last', id);
    // ignores on purpose: storage can be blocked or full; the next start then opens the first board
  } catch (_e) {}
  dueIndex();
}
