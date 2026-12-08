import type { CardOf } from '../../shared/model.ts';
import { fit } from '../canvas/handles.ts';
import { saveNow } from '../core/history.ts';
import { session } from '../core/state.ts';
import { changeBoard } from '../library/boardWrites.ts';
import { miniCache } from '../library/homeTiles.ts';
import { openBoard } from '../library/openBoard.ts';
import { refreshBoards } from '../library/rowMenu.ts';
import { newBoard } from '../model/boards.ts';

// ---------- canvases: a board inside this board, like a folder you can open ----------
export async function openCanvas(c: CardOf<'canvas'>) {
  if (!c.board) {
    const child = newBoard(c.title || 'Untitled canvas');
    child.parent = session.board.id;
    child.folder = session.board.folder || null;
    c.board = child.id;
    await Fenmyr.save(child);
  }
  // the view it is left at, written with the board as every save writes it
  await saveNow();
  const id = c.board;
  miniCache.delete(id);
  if (!(await openBoard(id))) return;
  fit(session.board.cards);
}

export async function renameChild(c: CardOf<'canvas'>) {
  if (!c.board) return;
  const name = c.title;
  if (!name) return;
  let renamed = false;
  await changeBoard(c.board, b => {
    renamed = b.name !== name;
    b.name = name;
    return renamed;
  });
  if (renamed) void refreshBoards();
}
