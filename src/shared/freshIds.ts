import type { Card, Wire } from './model.ts';

// Copies of cards and wires with ids of their own. Card ids are never reused across boards, so every copy a board is made
// from (a paste, an Option-drag, a starter board) goes through here, and each copy points at the copies of whatever it
// held rather than at the originals. Nothing here reads a page or a board; `mint` is the caller's id maker.

// through JSON, as a card is saved, so a copy holds nothing a file would not
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Where each card and each group went: the original's id, and the new one it was given. */
export type Renewal = { cards: Record<string, string>; groups: Record<string, string> };

/** Gives each of these cards its new id. A card left out is one the copy does not hold. */
export function renewal(cards: readonly Card[], mint: () => string): Renewal {
  const r: Renewal = { cards: {}, groups: {} };
  for (const c of cards) r.cards[c.id] = mint();
  return r;
}

/** A fresh copy of a card, pointing at the copies of whatever it holds (collection cards, frame contents, its group). */
export function renewCard(c: Card, r: Renewal, mint: () => string): Card {
  const n: Card = { ...plain(c), id: r.cards[c.id] ?? mint() };
  if (n.type === 'collection') {
    n.kids = n.kids.map(k => r.cards[k] ?? '').filter(Boolean);
    if (n.colOf)
      n.colOf = Object.fromEntries(
        Object.entries(n.colOf)
          .filter(([k]) => r.cards[k])
          .map(([k, v]) => [r.cards[k] ?? k, v]),
      );
  }
  if (n.onFrame) {
    const screen = r.cards[n.onFrame];
    if (screen) n.onFrame = screen;
    else delete n.onFrame;
  }
  if (n.group) n.group = r.groups[n.group] ??= mint();
  return n;
}

/** A fresh copy of a wire, joining the copies of the cards it joined. */
export const renewWire = (l: Wire, r: Renewal, mint: () => string): Wire => ({
  ...l,
  id: mint(),
  a: r.cards[l.a] ?? l.a,
  b: r.cards[l.b] ?? l.b,
});

/** A board's cards, wires and Unsorted cards, copied together with new ids and every reference between them moved over. */
export function renewAll(
  from: { cards: readonly Card[]; wires?: readonly Wire[]; tray: readonly Card[] },
  mint: () => string,
) {
  const r = renewal([...from.cards, ...from.tray], mint);
  return {
    cards: from.cards.map(c => renewCard(c, r, mint)),
    wires: (from.wires ?? []).map(l => renewWire(l, r, mint)),
    tray: from.tray.map(c => renewCard(c, r, mint)),
  };
}
