// The parts of web/themes.css that light and shade something from a fill of its own rather than from the board's colour: a well
// filled with its own colour, and a card resting on a section with a colour. tools/themes-css.ts writes them into the file.
import { PASTELS } from '../src/web/settings/cardFills.ts';
import { DERIVED } from '../src/web/settings/derived.ts';

// A well with a fill of its own, not the panel's or the board's (a coloured section, a switch's accent), is pressed in with a
// light and a shade worked out from that fill, by the same formulas the board's wells take from --board, so its edges are its
// own colour lit and shaded rather than the board's grey laid over it. Each such well is listed here with the colour it is
// filled with. tests/ownWells.ts fails on a well that has a fill of its own and is not listed, on one listed that is still shaded
// from the board, and on an entry it can't find.
export const OWN_WELLS: [selector: string, fill: string][] = [
  // a section with a colour of its own is a well of that colour; one left white is the panel's colour, as every well is
  ['body .card.section:not(.look-sketch, .c-white) .sec-glass', 'var(--sec-fill)'],
  // Myra's messages and message box are filled with her chat window's colour, which in a light look is lighter than the board
  ['body .m-chat :is(.mc-list, .mc-form)', 'var(--float-well)'],
  // a switch that is on is filled with the accent to the track's edge
  ['.tgl:checked', 'var(--pink-deep)'],
  // a chosen colour on the draw bar and in a card's colour menu is the whole disc
  ['#drawbar .db-colors button.on', 'var(--sw)'],
  ['.sb-pop .sb-dots button.on', 'var(--sw)'],
];
// the same selector where <body> has a class: one that starts at <body> takes it there, any other is put under it
const under = (cls: string, selector: string) =>
  `body${cls} ${selector.startsWith('body ') ? selector.slice(5) : selector}`;
const darkOf = (selector: string) => under('.dark', selector);
const SINKS = ['--sink-hi', '--sink-lo', '--sink-wash'];
/** What a light or a shade is worked out by: one formula, or the light looks' and the dark looks'. */
export type Formulas = Record<string, string | [light: string, dark: string]>;
// each of `names` as derived.ts works it out in a mode (0 light, 1 dark), from `fill` in place of the board's colour
const fromFill = (names: string[], mode: 0 | 1, fill: string, table: Formulas = DERIVED) =>
  names.map(name => {
    const e = table[name],
      v = Array.isArray(e) ? e[mode] : e;
    if (v === undefined) throw new Error(`no ${name} in derived.ts`);
    return `${name}: ${v.replaceAll('var(--board)', fill)}`;
  });
const rule = (selector: string, lines: string[]) => `  ${selector} {\n${lines.map(l => `    ${l};`).join('\n')}\n  }`;
/** The rules that press each of OWN_WELLS in with its own fill; `inset` is the raised looks' --inset-shadow line. */
export const ownWellBlock = (inset: string) => {
  const all = OWN_WELLS.map(([selector]) => selector);
  return `@container style(--surface-kind: raised) {\n${[
    ...OWN_WELLS.map(([selector, fill]) => rule(selector, [`--well-fill: ${fill}`])),
    rule(all.join(',\n  '), [...fromFill(SINKS, 0, 'var(--well-fill)'), inset]),
    rule(all.map(darkOf).join(',\n  '), fromFill(SINKS, 1, 'var(--well-fill)')),
  ].join('\n')}\n}`;
};

// What a section with a colour is filled with, from the colour's card fill: the colour itself, and in a dark look a share of it
// in the panel's, as a dark card's own is dimmed. A section's well takes it as --sec-fill, and a card resting on such a section
// takes it as --ground (below), so the two can't drift apart.
const sectionFill = (fill: string): [light: string, dark: string] => [
  fill,
  `color-mix(in oklab, ${fill} 34%, var(--raised-fill))`,
];
// A card resting on a section with a colour (src/web/canvas/grounds.ts marks it data-ground with the colour's name) is lit and
// shaded from that section's fill instead of the board's, by the same formulas. A variable that reads another is worked out where
// it is declared, so every one the card's shadow reads is declared again on the card. White and a sketch section are no ground.
const LIFTS = ['--lift-hi', '--lift-lo', '--lift-lo-soft', '--lift-rim'];
const GROUNDS = Object.keys(PASTELS).filter(name => name !== 'white');
/** The section fill rules, and the light and shade of a card resting on a section with a colour. */
export const groundBlock = () => {
  const [light, dark] = sectionFill('var(--fill)'),
    on = (name: string) => `.card[data-ground="${name}"]`;
  return `@container style(--surface-kind: raised) {\n${[
    rule('.card.section', [`--sec-fill: ${light}`]),
    rule('body.dark .card.section', [`--sec-fill: ${dark}`]),
    ...GROUNDS.map(name => rule(on(name), [`--ground: ${sectionFill(`var(--card-${name})`)[0]}`])),
    ...GROUNDS.map(name => rule(`body.dark ${on(name)}`, [`--ground: ${sectionFill(`var(--card-${name})`)[1]}`])),
    rule('.card[data-ground]', fromFill(LIFTS, 0, 'var(--ground)')),
    rule('body.dark .card[data-ground]', fromFill(LIFTS, 1, 'var(--ground)')),
  ].join('\n')}\n}`;
};

// A finish (tools/themes-matte.ts) works out the same light and shade by formulas of its own, under its class on <body>
const MATTE_SINKS = [...SINKS, '--matte-deep'],
  MATTE_LIFTS = [...LIFTS, '--matte-hi'];
/** The wells of their own fill, in a finish. */
export const ownWells = (table: Formulas, inset: string, finish: string) => {
  const all = OWN_WELLS.map(([selector]) => selector),
    on = (cls: string) => all.map(s => under(cls, s)).join(',\n  ');
  return [
    rule(on(`.${finish}`), [...fromFill(MATTE_SINKS, 0, 'var(--well-fill)', table), inset]),
    rule(on(`.dark.${finish}`), fromFill(MATTE_SINKS, 1, 'var(--well-fill)', table)),
  ].join('\n');
};
/** The cards resting on a section with a colour, in a finish. */
export const sectionCards = (table: Formulas, finish: string) =>
  [
    rule(`body.${finish} .card[data-ground]`, fromFill(MATTE_LIFTS, 0, 'var(--ground)', table)),
    rule(`body.dark.${finish} .card[data-ground]`, fromFill(MATTE_LIFTS, 1, 'var(--ground)', table)),
  ].join('\n');
