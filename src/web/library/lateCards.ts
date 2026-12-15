import { nounOf } from '../../shared/cardTypes.ts';
import { counted } from '../../shared/contextFit.ts';
import type { Card } from '../../shared/model.ts';
import { appState } from '../core/state.ts';
import { noteStatus } from '../myra/status.ts';
import { toTrayOf } from './boardWrites.ts';

// what the cards are, by kind in the order they came: "2 images", "an image and a vault note"
function whatOf(cards: readonly Card[]) {
  const kinds = new Map<string, Card[]>();
  for (const c of cards) kinds.set(c.type, [...(kinds.get(c.type) ?? []), c]);
  return [...kinds.values()]
    .flatMap(same => (same[0] ? [counted(same.length, nounOf(same[0], 1), nounOf(same[0], 2))] : []))
    .join(' and ');
}

/** Keeps cards made for a board the person has since left in that board's Unsorted tray, and says so on the status
 *  line, which a screen reader hears too, since nothing else shows where they went. */
export async function keepForLater(boardId: string, cards: readonly Card[]) {
  if (!cards.length) return;
  await toTrayOf(boardId, cards);
  const name = appState.boardList.find(b => b.id === boardId)?.name,
    where = name ? `${name}’s Unsorted` : 'the Unsorted tray of the board you left';
  noteStatus(`${whatOf(cards)} went to ${where}`);
}
