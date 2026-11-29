import { formatOf, upgradeBoard } from './boardFormat.ts';
import { type Card, readCards, type Wire } from './model.ts';
import { readWires } from './readWires.ts';

// The cards and the wires that a template or a copy holds, read from the format it was written in the way a board file's
// are: an older one has its parts moved onto their current names first.
export function readCopy(raw: Record<string, unknown>): { cards: Card[]; wires: Wire[] } {
  const now = upgradeBoard(raw);
  return { cards: readCards(now.cards, formatOf(now)), wires: readWires(now.wires) };
}
