// A small picture of what a theme gives: its board, a panel with a mark in the accent, and three cards. How the cards and the
// panel are drawn is read by web/style.css from data-lp-* attributes on an element around the pictures, so a picture is drawn
// once and a change of setting redraws none. It has no grid: a theme doesn't choose one, and its dots only blur the colours.
import type { Theme } from './themes.ts';

// taken by name, so every theme shows the same three cards. They are the three furthest apart in most themes
const CARDS = ['butter', 'mint', 'lilac'];

/** The markup of one theme's picture. It says nothing to a screen reader, so what holds it has a name of its own. */
export function lookPreview(t: Theme) {
  const { bg, panel, ink, accent, cards } = t.tokens,
    // Clear and Lantern outline their cards whatever Card style is
    outlined = t.surface === 'solid' ? ' outlined' : '',
    drawn = CARDS.map(name => {
      const card = cards[name],
        fill = card?.fill ?? panel,
        // a Splash card's corner is drawn in the card's stronger colour, as on the board
        splash = card?.dot ?? panel;
      return `<i class="lp-card" style="--lp-fill:${fill};--lp-splash:${splash}"></i>`;
    }).join('');
  const colours = `--lp-board:${bg};--lp-panel:${panel};--lp-ink:${ink};--lp-accent:${accent}`,
    inside = `<i class="lp-panel"></i>${drawn}`;
  return `<span class="lp ${t.mode}${outlined}" aria-hidden="true" style="${colours}">${inside}</span>`;
}
