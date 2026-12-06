import { remember, save } from '../core/history.ts';
import { byId, session } from '../core/state.ts';
import { renderCard } from './render.ts';

const cardsOf = (ids: readonly string[]) => ids.map(byId).filter(c => c !== undefined);

/** True when there are cards and every one is locked: the state that makes the next lock press unlock them. */
export const allLocked = (ids: readonly string[]) => {
  const cards = cardsOf(ids);
  return cards.length > 0 && cards.every(c => c.locked);
};

/** Locks the cards, or unlocks them when every one is already locked. The caller names every card to change, a group
 *  already widened to its pieces. One undo step, and the selection stays as it was, so that pressing again unlocks. */
export function toggleLock(ids: readonly string[]) {
  const cards = cardsOf(ids);
  if (!cards.length) return;
  const lock = !allLocked(ids);
  remember();
  for (const c of cards) {
    c.locked = lock || undefined;
    renderCard(c);
  }
  save(); // redraws the Layers panel too
}

/** What a lock press on these cards acts on: each one's whole group, as its row in Layers does, so the menu, the shortcut
 *  and Layers can't disagree. */
export const lockSet = (ids: readonly string[]) => {
  const groups = new Set(cardsOf(ids).flatMap(c => (c.group ? [c.group] : [])));
  return session.board.cards.filter(c => ids.includes(c.id) || (c.group && groups.has(c.group))).map(c => c.id);
};
