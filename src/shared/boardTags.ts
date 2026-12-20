import { isTagged } from './cardTypes.ts';
import type { Board } from './model.ts';

/** Keeps the board's list of tags to the ones its notes and Docs use, in the order they first appeared. One nobody uses
 *  any more drops off. */
export function syncBoardTags(board: Board) {
  const used = new Map<string, string>();
  for (const c of board.cards)
    if (isTagged(c.type)) for (const t of c.tags || []) if (!used.has(t.toLowerCase())) used.set(t.toLowerCase(), t);
  const keep = (board.tags || []).filter(t => used.has(t.toLowerCase()));
  used.forEach((t, k) => {
    if (!keep.some(x => x.toLowerCase() === k)) keep.push(t);
  });
  if (keep.length) board.tags = keep;
  else delete board.tags;
}
