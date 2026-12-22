// The Card style row in Settings, Appearance, Cards and grid: how notes, lists, sections and a kanban's cards sit on the board. It is
// drawn here and wired by licenses.ts through its data-seg, as the Panels row is, and it is the one place that says what the
// setting does to the page: a class on <body> that web/style.css reads, or none for Flat.
import { $ } from '../core/dom.ts';
import { SHORTCUTS } from '../input/keymap.ts';
import { segHtml } from '../ui/seg.ts';
import { CARD_STYLES, type CardStyle, settings } from './settings.ts';
import type { Theme } from './themes.ts';

export const CARD_STYLE_NAMES: Record<CardStyle, string> = { flat: 'Flat', raised: 'Raised', grey: 'Grey' };

// the class each style puts on <body>, none for Flat, which is how cards have always been drawn
const CLASS: Record<CardStyle, string | null> = { flat: null, raised: 'cards-raised', grey: 'cards-grey' };

/** Draws the group into its row, once, before licences.ts wires Settings' choices, and puts the key that cycles it beside the
 *  row's name, as the keymap spells it. */
export function initCardStyleChoice() {
  $('cardStyleSeg').innerHTML = segHtml({
    label: 'Card style',
    value: settings.cardStyle,
    options: CARD_STYLES.map(value => ({ value, text: CARD_STYLE_NAMES[value] })),
    attrs: 'data-seg="cardStyle"',
  });
  $('cardStyleKey').textContent = SHORTCUTS.find(s => s.id === 'cardStyle')?.keys ?? '';
}

/** Puts the chosen style on the page. Clear and Lantern keep their outlined, straight cards whatever is chosen, so they have no
 *  class and no row to choose from. */
export function applyCardStyle(surface: Theme['surface']) {
  const offered = surface !== 'solid';
  $('cardStyleRow').hidden = !offered;
  for (const style of CARD_STYLES) {
    const name = CLASS[style];
    if (name) document.body.classList.toggle(name, offered && settings.cardStyle === style);
  }
}
