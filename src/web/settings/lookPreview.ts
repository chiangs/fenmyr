// A small picture of a theme: its board, a panel with a mark in the accent, and three cards. It shows only what the theme
// decides. Card style, Panels and Grid shape are choices beside it, so they change no picture, and the cards keep their whole
// colour to compare.
import type { Theme } from './themes.ts';

// taken by name, so every theme shows the same three cards. They are the three furthest apart in most themes
const CARDS = ['butter', 'mint', 'lilac'];

/** The markup of one theme's picture. It says nothing to a screen reader, so what holds it has a name of its own. */
export function lookPreview(t: Theme) {
  const { bg, panel, ink, accent, cards } = t.tokens,
    // Clear and Lantern outline their cards and panels
    outlined = t.surface === 'solid' ? ' outlined' : '',
    drawn = CARDS.map(name => {
      const fill = cards[name]?.fill ?? panel;
      return `<i class="lp-card" style="--lp-fill:${fill}"></i>`;
    }).join('');
  const colours = `--lp-board:${bg};--lp-panel:${panel};--lp-ink:${ink};--lp-accent:${accent}`,
    inside = `<i class="lp-panel"></i>${drawn}`;
  return `<span class="lp ${t.mode}${outlined}" aria-hidden="true" style="${colours}">${inside}</span>`;
}
