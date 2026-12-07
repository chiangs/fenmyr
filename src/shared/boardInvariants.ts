import type { Card, Wire } from './model.ts';

// What a board must hold for its cards and wires to find each other. `check` reports these and `repair` fixes them, so the
// same two passes run either way and can't disagree about what is wrong.
export type Violation =
  | { kind: 'duplicateCard'; id: string }
  | { kind: 'duplicateWire'; id: string }
  | { kind: 'wireEnd'; wire: string; card: string }
  | { kind: 'kid'; collection: string; card: string }
  | { kind: 'colOf'; collection: string; card: string }
  | { kind: 'onFrame'; card: string; frame: string };

// A card is on the board or in Unsorted (`tray`), and a wire joins two cards, in `wires` or `trayWires`. A wire may name a
// card of either list: Unsorted keeps only wires between its own cards, but dropping a wire for the list its end sits in
// would lose a line this check has no proof is wrong.
type Lists = { cards?: Card[]; tray?: Card[]; wires?: Wire[]; trayWires?: Wire[] };

/** What is wrong with this board, found without changing it. */
export const check = (board: Lists): Violation[] => scan(board, null);

/** Fixes the board in place and says what it fixed. A later card or wire with a taken id gets `newId()`; a wire with an
 * end that is no card goes; a collection's missing kid, a `colOf` key and an `onFrame` for no card are removed. Nothing is
 * reordered and no other field is touched, so a field this build doesn't know stays. Running it again finds nothing. */
export const repair = (board: Lists, newId: () => string): Violation[] => scan(board, newId);

function scan(board: Lists, newId: (() => string) | null): Violation[] {
  const found: Violation[] = [],
    cards = [...(board.cards ?? []), ...(board.tray ?? [])],
    wireLists = [board.wires, board.trayWires].filter(list => list !== undefined),
    known = new Set(cards.map(c => c.id)),
    used = new Set([...known, ...wireLists.flat().map(w => w.id)]);
  const fresh = (mint: () => string): string => {
    let id = mint();
    while (used.has(id)) id = mint();
    used.add(id);
    return id;
  };

  for (const c of cards) {
    if (c.type === 'collection') {
      const gone = c.kids.filter(k => !known.has(k));
      for (const card of gone) found.push({ kind: 'kid', collection: c.id, card });
      if (newId && gone.length) removeAll(c.kids, gone);
      const orphans = c.colOf && typeof c.colOf === 'object' ? Object.keys(c.colOf).filter(k => !known.has(k)) : [];
      for (const card of orphans) {
        found.push({ kind: 'colOf', collection: c.id, card });
        if (newId && c.colOf) delete c.colOf[card];
      }
    }
    if (c.onFrame !== undefined && !known.has(c.onFrame)) {
      found.push({ kind: 'onFrame', card: c.id, frame: c.onFrame });
      if (newId) delete c.onFrame;
    }
  }

  // after the references, so a collection is named by the id it had when it was read
  const seenCards = new Set<string>();
  for (const c of cards) {
    if (seenCards.has(c.id)) {
      found.push({ kind: 'duplicateCard', id: c.id });
      if (newId) c.id = fresh(newId);
    }
    seenCards.add(c.id);
  }

  // a wire with a lost end goes before ids are compared, so it can't make its twin look like the later one
  const seenWires = new Set<string>();
  for (const list of wireLists) {
    const lost: Wire[] = [];
    for (const w of list) {
      const ends = [...new Set([w.a, w.b])].filter(end => !known.has(end));
      for (const card of ends) found.push({ kind: 'wireEnd', wire: w.id, card });
      if (ends.length) lost.push(w);
      else {
        if (seenWires.has(w.id)) {
          found.push({ kind: 'duplicateWire', id: w.id });
          if (newId) w.id = fresh(newId);
        }
        seenWires.add(w.id);
      }
    }
    if (newId && lost.length) removeAll(list, lost);
  }
  return found;
}

// in place, so a list somebody already holds changes too; the others keep their order
function removeAll<T>(list: T[], gone: readonly T[]) {
  const out = new Set(gone),
    kept = list.filter(x => !out.has(x));
  list.splice(0, list.length, ...kept);
}
