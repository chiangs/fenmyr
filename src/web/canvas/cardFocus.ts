// A card the keyboard reaches is selected, as in a design tool: Tab walks the cards in stacking order, and the card it
// lands on becomes the selection, brought into view if it is off screen. A card a press focuses is left to the press,
// which selects as it always has. Escape from typing gives the focus back to the card (backToCard in selection.ts).

import { cardsEl } from '../core/dom.ts';
import { byId, session } from '../core/state.ts';
import { revealCards } from '../panels/zoomMenu.ts';
import { selectOnly } from './selection.ts';

export function initCardFocus() {
  cardsEl.addEventListener('focusin', e => {
    const el = e.target;
    if (!(el instanceof HTMLElement) || el.parentElement !== cardsEl || !el.matches(':focus-visible')) return;
    const id = el.dataset.id,
      c = id ? byId(id) : undefined;
    // a selection the card is already in stays as it is, so Escape from the selection bar keeps every card it had
    if (!id || !c || session.sel.has(id)) return;
    selectOnly([id]);
    revealCards([c], undefined, true);
  });
}
