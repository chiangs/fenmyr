// The Card style row in Settings, Appearance, Cards and grid: how notes, lists, sections and a kanban's cards sit on the board, and
// under it Splash corner, where a Splash card's colour sits. They are drawn here and wired by licenses.ts through their data-seg, as
// the Panels row is, and this is the one place that says what they do to the page: classes on <body> that web/style.css reads, or none for Flat.
import { $ } from '../core/dom.ts';
import { SHORTCUTS } from '../input/keymap.ts';
import { segHtml } from '../ui/seg.ts';
import { CARD_STYLES, type CardStyle, SPLASH_CORNERS, type SplashCorner, settings } from './settings.ts';
import type { Theme } from './themes.ts';

export const CARD_STYLE_NAMES: Record<CardStyle, string> = { flat: 'Flat', raised: 'Raised', splash: 'Splash' };

// the class each style puts on <body>, none for Flat, which is how cards have always been drawn
const CLASS: Record<CardStyle, string | null> = { flat: null, raised: 'cards-raised', splash: 'cards-splash' };

const CORNER_NAMES: Record<SplashCorner, string> = { top: 'Top right', bottom: 'Bottom right' };

/** Draws the groups into their rows, once, before licences.ts wires Settings' choices, and puts the key that cycles the style
 *  beside its row's name, as the keymap spells it. */
export function initCardStyleChoice() {
  $('cardStyleSeg').innerHTML = segHtml({
    label: 'Card style',
    value: settings.cardStyle,
    options: CARD_STYLES.map(value => ({ value, text: CARD_STYLE_NAMES[value] })),
    attrs: 'data-seg="cardStyle"',
  });
  $('splashCornerSeg').innerHTML = segHtml({
    label: 'Splash corner',
    value: settings.splashCorner,
    options: SPLASH_CORNERS.map(value => ({ value, text: CORNER_NAMES[value] })),
    attrs: 'data-seg="splashCorner"',
  });
  $('cardStyleKey').textContent = SHORTCUTS.find(s => s.id === 'cardStyle')?.keys ?? '';
}

let restyled = () => {};
/** What lays the board out again once a style has changed: kanban.ts sets it, as importing it here would join a cycle. */
export const layoutOnRestyle = (fn: () => void) => {
  restyled = fn;
};

/** Puts the chosen style and corner on the page. Clear and Lantern keep their outlined cards whatever is chosen, so they have no
 *  class and no row to choose from, and the corner has one only with Splash. */
export function applyCardStyle(surface: Theme['surface']) {
  const { classList } = document.body,
    before = classList.value,
    offered = surface !== 'solid';
  $('cardStyleRow').hidden = !offered;
  for (const style of CARD_STYLES) {
    const name = CLASS[style];
    if (name) classList.toggle(name, offered && settings.cardStyle === style);
  }
  const splash = offered && settings.cardStyle === 'splash';
  $('splashCornerRow').hidden = !splash;
  classList.toggle('splash-bottom', splash && settings.splashCorner === 'bottom');
  // a kanban's cards are as tall as what they draw, and each style gives the words and the Due their own room
  if (classList.value !== before) restyled();
}
