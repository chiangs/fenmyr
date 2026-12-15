// The Tab key skips what is not drawn, and a card far from the view is not (canvas/offView.ts). So before Tab or Shift+Tab
// moves the focus, this works out which card it would reach if every card were drawn and draws that one, and the keys
// then go through the cards in the same order as they do on a board that is small enough to draw whole.
import { cardsEl } from '../core/dom.ts';

// What a card has that the Tab key can stop on.
const PARTS =
  'a[href], button, input:not([type="hidden"]), select, textarea, iframe, [contenteditable]:not([contenteditable="false"]), [tabindex]';

// tabIndex is -1 on a part left out of the order on purpose (a note's tag buttons are). A card hidden from the board
// (the eye in Layers) is display: none, which leaves nothing in it to stop on; one that is not drawn here is not, since
// the default for checkVisibility leaves visibility out of it.
const stop = (el: Element) =>
  el instanceof HTMLElement && el.tabIndex >= 0 && !el.matches(':disabled') && el.checkVisibility();
// a card is a stop itself (canvas/cardFocus.ts), and its parts come after it
const stopsIn = (card: Element) => [card, ...card.querySelectorAll(PARTS)].filter(stop);
const hasStop = (card: Element) => stopsIn(card).length > 0;

/** The first card with a stop after place `from` going forward, or before it with `back`. `from` is the place of the card
 *  that holds the focus in `cards`, -1 for a focus ahead of all of them and `cards.length` for one past them. */
function cardAfter(cards: readonly Element[], from: number, back: boolean): Element | null {
  const step = back ? -1 : 1;
  for (let i = from + step; i >= 0 && i < cards.length; i += step) {
    const card = cards[i];
    if (card && hasStop(card)) return card;
  }
  return null;
}

// The card the browser takes the focus to next, if every card were drawn. Null when it stays where it is or leaves the cards.
function reached(back: boolean): Element | null {
  const cards = [...cardsEl.children],
    active = document.activeElement;
  if (!active) return null;
  const at = cards.findIndex(card => card.contains(active));
  const card = cards[at];
  if (card) {
    // the browser stays in this card while it has a stop further on
    const side = back ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    const more = stopsIn(card).some(el => el !== active && active.compareDocumentPosition(el) & side);
    return more ? null : cardAfter(cards, at, back);
  }
  if (cardsEl.contains(active)) return null;
  // a focus ahead of the cards, or one that holds them (the page itself, after a click on the bare board), goes forward into them
  const where = cardsEl.compareDocumentPosition(active);
  if (back ? where & Node.DOCUMENT_POSITION_FOLLOWING : where & Node.DOCUMENT_POSITION_PRECEDING)
    return cardAfter(cards, back ? cards.length : -1, back);
  return null;
}

/** Draws the card Tab or Shift+Tab is about to reach, through `show`, before the browser moves the focus. */
export function watchTab(show: (id: string) => void) {
  // capture, so it runs ahead of every handler that takes a key, and the browser's own move comes after them all
  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
      const next = reached(e.shiftKey);
      if (next instanceof HTMLElement && next.dataset.id) show(next.dataset.id);
    },
    true,
  );
}
