// Both sides of a clash on a card, drawn as the card looks (#518): this computer's as it is on the board, and the other
// computer's with its change made. Only cards drawn from their own fields alone, so a drawing loads and starts nothing; a
// clash on another card, its place, a wire or the board is told in words. Keep both puts the other computer's version
// beside this computer's as a card of its own.
import { editBoard } from '../../shared/boardEdits.ts';
import type { KeptClash } from '../../shared/clashes.ts';
import { renewal, renewCard } from '../../shared/freshIds.ts';
import { type Card, isCard } from '../../shared/model.ts';
import { paintCard, renderCard } from '../canvas/render.ts';
import { uid } from '../core/base.ts';
import { remember } from '../core/history.ts';
import { session } from '../core/state.ts';

const DRAWN = new Set<string>(['note', 'checklist', 'text', 'bigTitle', 'colour']),
  // where a card sits shows nothing on a card drawn small
  PLACE = new Set<unknown>(['x', 'y', '@in', 'ord']),
  ON_CARD = new Set<unknown>(['card', 'item', 'column']);

// the room each side has in the review
const WIDE = 188,
  TALL = 132;

/** The card a clash is about, as it is here and with the other computer's change, when both can be drawn. */
export function sidesOf(clash: KeptClash): { ours: Card; theirs: Card } | null {
  const [on, id, part] = clash.at;
  if (clash.kind !== 'field' || !ON_CARD.has(on) || typeof id !== 'string') return null;
  if (on === 'card' && PLACE.has(part)) return null;
  const ours = session.board.cards.find(c => c.id === id),
    list = editBoard(session.board, clash.take).cards,
    theirs = Array.isArray(list) ? list.find(c => isCard(c) && c.id === id) : undefined;
  if (!ours || !isCard(theirs) || !DRAWN.has(ours.type) || theirs.type !== ours.type) return null;
  return { ours, theirs };
}

/** Draws `c` small into `box`, as it looks on the board but never selected, and not a part of it. */
export function drawSide(box: HTMLElement, c: Card) {
  const el = document.createElement('div');
  box.replaceChildren(el);
  // a copy, since drawing a title measures it onto the card it draws
  paintCard(el, structuredClone(c));
  el.classList.remove('sel', 'dim', 'find-cur', 'pop');
  Object.assign(el.style, { left: '0px', top: '0px', zoom: String(Math.min(1, WIDE / c.w, TALL / c.h)) });
}

/** Keep both: the other computer's version as a new card beside this computer's, one Undo step. False when the clash
 *  isn't on a card that can be drawn. */
export function keepBoth(clash: KeptClash) {
  const sides = sidesOf(clash);
  if (!sides) return false;
  const { ours, theirs } = sides,
    copy = renewCard(theirs, renewal([theirs], uid), uid);
  copy.x = ours.x + ours.w + 24;
  copy.y = ours.y;
  // the save after gives it a key on top
  delete copy.ord;
  remember();
  session.board.cards.push(copy);
  renderCard(copy, true);
  return true;
}
