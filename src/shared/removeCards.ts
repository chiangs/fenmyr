import type { Card, Wire } from './model.ts';

// The lists a card can be in and a wire can join; `trayWires` is optional on a board that never sent a joined set to Unsorted.
type Lists = { cards: Card[]; tray: Card[]; wires: Wire[]; trayWires?: Wire[] };

/** Takes these cards off the board and out of Unsorted, and everything that named them with them: a wire with an end on
 * one (in `wires` or `trayWires`), their ids in every collection's `kids` and `colOf`, and an `onFrame` that names one.
 * With `respectLock`, a locked card stays and so does everything that names it. What stays keeps its order and every
 * other field is left alone. Returns the cards it removed, so a caller can redraw them. */
export function removeCards(board: Lists, ids: Iterable<string>, { respectLock }: { respectLock: boolean }): Card[] {
  const asked = new Set(ids),
    gone: Card[] = [];
  const keep = (list: Card[]) =>
    list.filter(c => {
      const out = asked.has(c.id) && !(respectLock && c.locked);
      if (out) gone.push(c);
      return !out;
    });
  board.cards = keep(board.cards);
  board.tray = keep(board.tray);
  if (!gone.length) return gone;

  const out = new Set(gone.map(c => c.id)),
    unwired = (list: Wire[]) => list.filter(w => !out.has(w.a) && !out.has(w.b));
  board.wires = unwired(board.wires);
  if (board.trayWires) board.trayWires = unwired(board.trayWires);
  for (const c of [...board.cards, ...board.tray]) {
    if (c.type === 'collection') {
      if (c.kids.some(k => out.has(k))) c.kids = c.kids.filter(k => !out.has(k));
      if (c.colOf) for (const k of out) delete c.colOf[k];
    }
    if (c.onFrame !== undefined && out.has(c.onFrame)) delete c.onFrame;
  }
  return gone;
}
