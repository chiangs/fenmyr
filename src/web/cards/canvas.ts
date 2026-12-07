import type { CardOf } from '../../shared/model.ts';
import { fit } from '../canvas/handles.ts';
import { session } from '../core/state.ts';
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
  session.board.view = session.view;
  await Fenmyr.save(session.board);
  const id = c.board;
  miniCache.delete(id);
  if (!(await openBoard(id))) return;
  fit(session.board.cards);
}

export async function renameChild(c: CardOf<'canvas'>) {
  if (!c.board) return;
  const b = await Fenmyr.load(c.board);
  if (b && c.title && b.name !== c.title) {
    b.name = c.title;
    await Fenmyr.save(b);
    void refreshBoards();
  }
}
