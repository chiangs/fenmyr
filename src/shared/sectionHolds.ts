import type { Card } from './model.ts';
import { sitsIn } from './processSeed.ts';

const kidsOf = (cards: readonly Card[]) => new Set(cards.flatMap(c => (c.type === 'collection' ? c.kids : [])));

/** The cards in `section`: those whose middle is inside it (`sitsIn`), but not one a collection holds, which goes where
 *  its collection goes. `cards` is the board's. */
export function heldIn(section: Card, cards: readonly Card[]): Card[] {
  const near = cards.filter(c => sitsIn(section, c));
  if (!near.length) return near;
  const kids = kidsOf(cards);
  return near.filter(c => !kids.has(c.id));
}

/** The ids `picked` stands for: themselves and, for each section among them, every card that sits in it, down through
 *  sections inside sections. Both a build and Prototype this take what a selected layout, lane or frame holds, so what
 *  they send follows the board's geometry and never the order of its cards. `cards` is the board's; an id that is not
 *  among them is kept as it is. */
export function withHeld(cards: readonly Card[], picked: Iterable<string>): Set<string> {
  const byId = new Map(cards.map(c => [c.id, c])),
    out = new Set<string>();
  let kids: ReadonlySet<string> | undefined;
  const take = (id: string) => {
    if (out.has(id)) return;
    out.add(id);
    const c = byId.get(id);
    if (c?.type !== 'section') return;
    kids ??= kidsOf(cards);
    for (const k of cards) if (sitsIn(c, k) && !kids.has(k.id)) take(k.id);
  };
  for (const id of picked) take(id);
  return out;
}
