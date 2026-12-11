import type { Card, Wire } from './model.ts';
import { arrowOf } from './wireArrow.ts';

type Piece = Pick<Card, 'id' | 'type' | 'x' | 'y' | 'w' | 'h' | 'hidden'>;
type Link = Pick<Wire, 'a' | 'b' | 'arrow'>;

/** Whether a section holds a card: the middle of the card is inside it. A section is held by a bigger one only, and a
 *  hidden card belongs to none. Dragging a card in makes it join and dragging it out makes it leave, so this is all
 *  there is to membership. */
export const sitsIn = (s: Piece, c: Piece) =>
  c.id !== s.id &&
  !c.hidden &&
  !(c.type === 'section' && c.w * c.h >= s.w * s.h) &&
  c.x + c.w / 2 > s.x &&
  c.x + c.w / 2 < s.x + s.w &&
  c.y + c.h / 2 > s.y &&
  c.y + c.h / 2 < s.y + s.h;

/** Whether cards brought from a board read as a process rather than screens: two notes joined by a wire with an arrow, or
 *  two notes joined by any wire that both sit in a section, as the steps of a swim lane do. Screens are not notes, so
 *  wired wireframe screens are not a process. */
export function looksLikeProcess(seed: { cards: readonly Piece[]; wires: readonly Link[] }): boolean {
  const notes = new Map(seed.cards.filter(c => c.type === 'note' && !c.hidden).map(c => [c.id, c])),
    sections = seed.cards.filter(c => c.type === 'section' && !c.hidden),
    inSection = (n: Piece) => sections.some(s => sitsIn(s, n));
  return seed.wires.some(w => {
    const a = notes.get(w.a),
      b = notes.get(w.b);
    return !!a && !!b && a !== b && (arrowOf(w) !== 'none' || (inSection(a) && inSection(b)));
  });
}
