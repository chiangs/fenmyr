// The matte finish on the page: a raised look drawn as hard matte rubber, with a fine grain, moulded edges, a deeper shade in the
// board's own colour, and the grid's shapes pressed into the board. This is the one place that says when the page has it: the class on
// <body> that web/themes.css, web/style.css and canvas/view.ts read. matteKey.ts is its key.
import { $ } from '../core/dom.ts';
import { settings } from './settings.ts';
import type { Theme } from './themes.ts';

/** Puts the finish on the page. Only a raised surface has a light and a shade to draw it with, so Clear, Lantern and Glass have no
 *  class and no row. */
export function applyMatteFinish(surface: Theme['surface']) {
  const offered = surface === 'raised' && !settings.glassPanels;
  $('matteRow').hidden = !offered;
  document.body.classList.toggle('matte', offered && settings.matte);
}
