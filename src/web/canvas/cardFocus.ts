// A card the keyboard reaches is selected, as in a design tool: Tab walks the cards in stacking order, and the card it
// lands on becomes the selection, brought into view if it is off screen. A card a press focuses is left to the press,
// which selects as it always has. Escape from typing gives the focus back to the card (backToCard in selection.ts).
// Enter on a card does what a double-click on it does, and the menu key or Shift+F10 opens its right-click menu.

import { cardsEl } from '../core/dom.ts';
import { byId, session } from '../core/state.ts';
import { onEditEnd, startEdit } from '../edit/editing.ts';
import { revealCards } from '../panels/zoomMenu.ts';
import { onBoard } from '../ui/cover.ts';
import { cardEl } from '../ui/dom.ts';
import { nameCard } from './render.ts';
import { selectOnly } from './selection.ts';

export function initCardFocus() {
  // typing in a card can rename it, and only a repaint names it otherwise
  onEditEnd(id => {
    const c = byId(id),
      el = cardEl(id);
    if (c && el) nameCard(el, c);
  });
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

// a point in the card that nothing covers, so the menu is about this card and opens on it
function menuAt(el: HTMLElement) {
  const b = el.getBoundingClientRect(),
    spots = [
      [0.5, 0.5],
      [0.15, 0.15],
      [0.85, 0.15],
      [0.15, 0.85],
      [0.85, 0.85],
    ].map(([fx = 0, fy = 0]) => ({ x: b.left + b.width * fx, y: b.top + b.height * fy })),
    // none: the board's menu falls back on the selection, which the focus put this card in
    at = spots.find(p => el.contains(document.elementFromPoint(p.x, p.y))) ?? spots[0];
  el.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: at?.x, clientY: at?.y, button: 2 }),
  );
}

/** After the board's own shortcuts, which take Enter first while a path, the pen or a crop is being edited. */
export function initCardKeys() {
  onBoard('keydown', e => {
    const el = e.target;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!(el instanceof HTMLElement) || el.parentElement !== cardsEl) return;
    const id = el.dataset.id,
      c = id ? byId(id) : undefined;
    if (!id || !c) return;
    if (e.key === 'Enter' && !e.shiftKey && !c.locked) {
      e.preventDefault();
      startEdit(id, el);
    } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault();
      menuAt(el);
    }
  });
}
