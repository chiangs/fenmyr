// The part of web/themes.css that draws the matte finish (src/web/settings/matteFinish.ts): what a raised look is lit and shaded with
// when it is hard rubber and not the soft panels of tools/themes-css.ts. Its light is low and stays on the piece, as a matte face throws none on
// what is around it, its shade is deep and keeps the board's colour, and its edges are moulded. Every colour is worked out from
// the board's own, so any theme, a colour of your own and Follow Caelestia take it.
import { type Formulas, ownWells, sectionCards } from './themes-own-fills.ts';

const from = (l: string, c: string) => `oklch(from var(--board) calc(l ${l}) calc(c * ${c}) h)`;

const LIGHT: Formulas = {
  // the light around a raised piece, barely there
  '--lift-hi': [from('+ .022', '1'), from('+ .015', '1')],
  '--lift-lo': [from('- .25', '1.02'), from('- .15', '.6')],
  '--lift-lo-soft': 'color-mix(in oklab, var(--lift-lo) 62%, transparent)',
  '--lift-rim': 'color-mix(in oklab, var(--matte-hi) 60%, transparent)',
  // the light along the piece's own top left edge, and the shade right where it meets what it rests on
  '--matte-hi': [from('+ .06', '.9'), from('+ .075', '1.1')],
  '--matte-deep': [from('- .36', '.8'), from('- .22', '.4')],
  '--sink-hi': [from('+ .05', '1'), from('+ .05', '1')],
  '--sink-lo': [from('- .19', '1.05'), from('- .15', '.75')],
  '--sink-wash': 'transparent',
};

const share = (token: string, percent: number) => `color-mix(in oklab, var(${token}) ${percent}%, transparent)`;

const INSET = `--inset-shadow: ${[
  `inset 2px 2px 3px ${share('--matte-deep', 45)}`,
  'inset 5px 6px 11px var(--sink-lo)',
  'inset -2px -2px 4px var(--sink-hi)',
].join(', ')}`;

// a thick edge with the light rolling over it at the top left and the shade at the bottom right
const BEVEL = [
  `inset 2px 2px 3px ${share('--matte-hi', 95)}`,
  `inset 5px 5px 10px ${share('--matte-hi', 45)}`,
  `inset -2px -2px 4px ${share('--lift-lo', 38)}`,
  `inset -7px -8px 14px ${share('--lift-lo', 20)}`,
];
// where the piece touches, close by, and wide. The widest reaches 32 px, the room the columns keep (tests/shadowRoom.ts)
const FALL = [
  `1px 2px 3px ${share('--matte-deep', 60)}`,
  `4px 6px 10px ${share('--lift-lo', 70)}`,
  '9px 11px 21px var(--lift-lo-soft)',
];
const LINES = [
  `--matte-bevel: ${BEVEL.join(', ')}`,
  `--raised-shadow: ${[...BEVEL, `-8px -8px 18px ${share('--lift-hi', 70)}`, ...FALL].join(', ')}`,
  `--rest-shadow: ${[...BEVEL, ...FALL].join(', ')}`,
  `--raised-shadow-sm: ${[
    `inset 1.5px 1.5px 2px ${share('--matte-hi', 95)}`,
    `inset -1.5px -2px 3px ${share('--lift-lo', 40)}`,
    `1px 1px 2px ${share('--matte-deep', 50)}`,
    `3px 4px 7px ${share('--lift-lo', 65)}`,
  ].join(', ')}`,
  `--float-shadow: ${[...BEVEL, `2px 3px 8px ${share('--matte-deep', 60)}`, '10px 16px 36px var(--lift-lo-soft)'].join(', ')}`,
  INSET,
];

const linesOf = (mode: 0 | 1) => Object.entries(LIGHT).map(([name, e]) => `${name}: ${Array.isArray(e) ? e[mode] : e}`);
const rule = (selectors: string[], lines: string[]) =>
  `${selectors.join(',\n')} {\n${lines.map(l => `  ${l};`).join('\n')}\n}`;

/** The matte finish of the raised themes, whose <body> is each of `light` and `dark`. */
export function matteBlock(light: string[], dark: string[]) {
  const matte = (selectors: string[]) => selectors.map(s => `${s}.matte`);
  return [
    rule(matte(light), [...linesOf(0), ...LINES]),
    rule(matte(dark), [...linesOf(1), ...LINES]),
    ownWells(LIGHT, INSET, 'matte'),
    sectionCards(LIGHT, 'matte'),
  ].join('\n');
}
