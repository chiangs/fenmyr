import { clearStuckDrag } from '../canvas/pointerKit.ts';
import { forgetMeasured } from '../cards/collection.ts';
import { dropHistory } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { findClose } from '../features/find.ts';
import { stopBoardMedia } from '../media/leaveMedia.ts';
import { setExpanded } from '../myra/chatExpand.ts';
import { dropPlan } from '../myra/heldPlan.ts';
import { forgetReplies } from '../myra/replyMemory.ts';
import { dropVibe } from '../myra/vibeHeld.ts';
import { closeColor } from '../ui/colorPicker.ts';
import { vaultNoteFull } from '../vault/notes.ts';

/** Clears what belongs to the board being left, so none of it reaches the board being opened: a new per-board field is
 *  cleared here. Runs once session.board is the new board and before anything draws it. It only clears: the new board's
 *  first undo step is taken once it has settled (resetHistory), and nothing is restored. */
export function resetForBoard() {
  session.sel.clear();
  session.selWire = null;
  session.editing = null;
  session.focusSet = null;
  session.space = false;
  appState.drag = null;
  clearStuckDrag();
  appState.mrotKeep = null;
  // a link already tapped still opens when its timer ends: that is the person's press, not the board's
  appState.lastTap = {};
  appState.histOpen = false;
  dropHistory();
  stopBoardMedia();
  forgetMeasured();
  vaultNoteFull.clear();
  forgetReplies();
  // after the selection and focus, so what Find dimmed comes back and the hint names no card of the board left
  findClose(undefined);
  setExpanded(false);
  dropPlan();
  dropVibe();
  closeColor();
}
