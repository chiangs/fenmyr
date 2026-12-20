import type { Card } from '../../shared/model.ts';
import { heldIn } from '../../shared/sectionHolds.ts';
import { COLORS } from '../core/base.ts';
import { cardsEl } from '../core/dom.ts';
import { whenSaved } from '../core/history.ts';
import { appState, session } from '../core/state.ts';
import { cardEl } from '../ui/dom.ts';

// ---------- the ground a card rests on. In a raised look a card on a section with a colour is lit and shaded from that
// section's fill rather than the board's (tools/themes-own-fills.ts writes the rules), so each card that sits in one is marked
// data-ground with the colour's name: the innermost such section, by the app's own test of what a section holds. A white or
// a sketch section is no ground. It is worked out from the board each time it is saved and left on the element only, so the
// board keeps nothing of it ----------

const isGround = (c: Card) =>
  c.type === 'section' && !c.hidden && c.look !== 'sketch' && !!c.color && c.color !== 'white' && !!COLORS[c.color];

function placeGrounds() {
  const board = session.board;
  if (!board) return;
  const want = new Map<string, string>();
  // smaller sections last, so the innermost one that holds a card has the last word
  const grounds = board.cards.filter(isGround).sort((a, b) => b.w * b.h - a.w * a.h);
  for (const s of grounds) for (const c of heldIn(s, board.cards)) want.set(c.id, s.color ?? '');
  for (const el of cardsEl.querySelectorAll<HTMLElement>('.card[data-ground]')) {
    const id = el.dataset.id ?? '';
    if (want.get(id) === el.dataset.ground) want.delete(id);
    else if (!want.has(id)) el.removeAttribute('data-ground');
  }
  for (const [id, colour] of want) {
    const el = cardEl(id);
    if (el) el.dataset.ground = colour;
  }
}

let queued = false;

/** Marks the grounds once the code that asked has finished, as a redraw of every card or a save does. A drag gives the card its
 *  own lift, so nothing is worked out while one is on: the save that ends it marks them. */
export function groundsSoon() {
  if (queued || appState.drag) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    placeGrounds();
  });
}

export function initGrounds() {
  // a move, a resize, a colour, an Undo and a card made or dropped are each a save
  whenSaved(groundsSoon);
}
