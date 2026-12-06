import { remember, save } from '../core/history.ts';
import { byId, session } from '../core/state.ts';
import { say } from '../myra/say.ts';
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

const REFUSED = {
  delete: "Locked cards can't be deleted. Unlock them first.",
  cut: "Locked cards can't be cut, only copied. Unlock them first.",
};

/** Which of these cards may be deleted or cut: the unlocked ones, so a locked card stays however it is asked to go. When
 *  nothing may, it says why once, because the person asked for something and nothing happened. */
export function removable(ids: Iterable<string>, how: keyof typeof REFUSED = 'delete') {
  const asked = [...ids],
    free = new Set(asked.filter(id => !byId(id)?.locked));
  if (asked.length && !free.size) say(REFUSED[how], 4000);
  return free;
}
