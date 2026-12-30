// The part of web/themes.css that draws the matte finish (src/web/settings/matteFinish.ts). Its pieces and wells have the edges of the raised
// look (tools/themes-css.ts), whose shadows read the colours set here. What differs is the grain, and in a light look the shade: it is deeper, and
// keeps the board's own strength of colour where the smooth one is twice as strong, as a matte face has no gleam. Every colour is
// worked out from the board's, so any theme, a colour of your own and Follow Caelestia take it.
import { type Formulas, ownWells, sectionCards } from './themes-own-fills.ts';

/** The shade a light look has in the matte finish, in place of derived.ts's. */
export const MATTE_SHADE: Formulas = {
  '--lift-lo': 'oklch(from var(--board) calc(l - .25) calc(c * 1.02) h)',
  '--sink-lo': 'oklch(from var(--board) calc(l - .19) calc(c * 1.05) h)',
};
const GRAIN = { light: '--grain: url("grain.png")', dark: '--grain: url("grain-dark.png")' };

// a main action is the plain accent: the smooth one's runs from a lighter accent, a gleam on a face that has none
const ACTION = [
  '--action-fill: var(--pink-deep)',
  '--action-hover-fill: color-mix(in oklab, var(--pink-deep), var(--shade) var(--accent-dim))',
];

const rule = (selectors: string[], lines: string[]) =>
  `${selectors.join(',\n')} {\n${lines.map(l => `  ${l};`).join('\n')}\n}`;

/** The matte finish of the raised themes, whose <body> is each of `light` and `dark`. */
export function matteBlock(light: string[], dark: string[]) {
  // a theme with a light and a dark look has one class for both, so the light one's rule says it is not for the dark
  const matte = (selectors: string[], mode = '') => selectors.map(s => `${s}.matte${mode}`),
    shade = Object.entries(MATTE_SHADE).map(([name, colour]) => `${name}: ${colour}`);
  return [
    rule(matte(light, ':not(.dark)'), [...shade, ...ACTION, GRAIN.light]),
    rule(matte(dark), [...ACTION, GRAIN.dark]),
    ownWells(MATTE_SHADE, 'matte'),
    sectionCards(MATTE_SHADE, 'matte'),
  ].join('\n');
}
