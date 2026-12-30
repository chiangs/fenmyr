// The colour themes. Each one sets every token for its mode, and the contrast it promises: AA or AAA.
// tests/themes.ts checks each theme against its promise, and the gaps a theme is still known to have.
import { PASTELS } from './cardFills.ts';
import { derive } from './derive.ts';
import type { CheckId } from './themeChecks.ts';
import {
  CRANBERRY_CREAM_LIGHT,
  CRANBERRY_JAM_DARK,
  CRANBERRY_JAM_LIGHT,
  DEFAULT_DARK,
  DEFAULT_LIGHT,
  FOG_DARK,
  FOG_LIGHT,
  MIDSUMMER_LIGHT,
  MOSS_DARK,
  POLAR_NIGHT_DARK,
  POOL_DARK,
  POOL_LIGHT,
} from './themeRaised.ts';

export type Mode = 'light' | 'dark';
export type Target = 'aa' | 'aaa';
// deep is the fill's own hue made strong enough to show as a mark on the panel: a kanban column's dot is drawn in it. dot is deep
// held against the board, which is what a Splash card sits on: the mark that says its colour holds the non-text target there.
// Snow's dot is not a mark but the colour of its splash, which only has to show on the panel (derive.ts)
export type CardColour = {
  fill: string;
  ink: string;
  soft: string;
  faint: string;
  link: string;
  deep: string;
  dot: string;
};
export type Tokens = {
  bg: string;
  dot: string;
  panel: string;
  surface2: string;
  ink: string;
  inkSoft: string;
  inkFaint: string;
  inkInverse: string;
  blush: string;
  accent: string;
  accentSoft: string;
  onAccentSoft: string;
  tglOnHandle: string;
  tglCheck: string;
  segInk: string;
  accentDeep: string;
  accentText: string;
  accentMark: string;
  accentGlow: string;
  accentDim: string;
  fieldEdge: string;
  accentTint: string;
  accentWash: string;
  accentMid: string;
  onAccent: string;
  onPastel: string;
  focus: string;
  onSelect: string;
  border: string;
  danger: string;
  ok: string;
  onDanger: string;
  dangerFill: string;
  dangerHover: string;
  pen: string;
  rec: string;
  snow: string;
  shade: string;
  cards: Record<string, CardColour>;
};
// how see-through a glass surface is: tint is the percent of the surface's own fill kept in the glass, sheen the white
// highlight's three gradient stops in percent, and dim the brightness of the blurred board behind it (1 leaves it as it is)
type Glass = { tint: number; sheen: [number, number, number]; dim: number };
export type Theme = {
  id: string;
  name: string;
  mode: Mode;
  target: Target;
  tokens: Tokens;
  // what a theme adds for people who can't rely on colour or fill: a 1.5 px outline in the border colour on every card, so its
  // edge doesn't depend on its fill or shadow, and cards that start straight (Settings' tilt switch can turn that off)
  outline: boolean;
  straight: boolean;
  // what the theme adds for people who can't rely on colour: Clear and Lantern print each note's colour name on it
  labels: boolean;
  // a thicker focus ring on every control and on a selected card, for the themes made to be seen without relying on colour
  ring: boolean;
  // the glass surfaces (the toolbar so far) of this theme, and how they are drawn: glass is see-through, solid is opaque
  // (Clear and Lantern, for people who find see-through panels hard to read), raised is the soft look: panels in the panel
  // colour, lit from the top left
  glass: Glass;
  surface: 'glass' | 'solid' | 'raised';
  // the resting fill of a control on the selection bar (--m-selbar-pill, which the mode gives every theme a wash for), for a
  // theme whose quiet hover, its blush, sits too near that wash to show (#868)
  barPill?: string;
  knownGaps: CheckId[];
};

// the variables a card's colours are written as: its fill and what reads on it. style.css gives each card its own
// through .c-<key>, so a Snow card that is light in one theme and dark in another needs nothing special
export function cardVars(key: string, c: CardColour): [string, string][] {
  const vars: [string, string][] = [
    [`--card-${key}`, c.fill],
    [`--card-${key}-ink`, c.ink],
    [`--card-${key}-soft`, c.soft],
    [`--card-${key}-faint`, c.faint],
    [`--card-${key}-link`, c.link],
  ];
  // a kanban column's dot, and the splash on a Splash card. Snow has no dot, since a section's is a ring in the soft ink, and its
  // splash is a doc's too
  if (key === 'white') vars.push(['--splash-white', c.dot]);
  else vars.push([`--k-${key}`, c.deep], [`--dot-${key}`, c.dot]);
  return vars;
}

// whether a theme prints each note's colour name on it; style.css shows the label when this is not none
export const LABEL_VAR = '--colour-label';
// the focus ring of a theme with `ring`: tools/themes-css.ts writes it, and tests/focusRing.ts holds every control to it
export const RING = { width: '3px', offset: '2px' };
// the class on <body> that turns that ring off: Settings, Appearance, Accessibility, Thicker focus ring
export const RING_OFF = 'no-thick-focus';
// and the one that gives every theme's surfaces the glass look, the board showing through them, blurred: Settings, Appearance,
// Look, Panels, Glass
export const GLASS_ON = 'glass-panels';

export const CARD_VAR_NAMES = Object.keys(PASTELS).flatMap(k =>
  cardVars(k, { fill: '', ink: '', soft: '', faint: '', link: '', deep: '', dot: '' }).map(([name]) => name),
);

// The order is the picker's within each mode: the raised themes, Default first, then the tinted ones, then the one made for
// accessibility. Default light stays first, since tools/themes-css.ts writes it as :root.
export const THEMES: Theme[] = [
  DEFAULT_LIGHT,
  DEFAULT_DARK,
  FOG_LIGHT,
  FOG_DARK,
  MIDSUMMER_LIGHT,
  CRANBERRY_CREAM_LIGHT,
  CRANBERRY_JAM_LIGHT,
  POOL_LIGHT,
  {
    id: 'clear-light',
    name: 'Clear',
    mode: 'light',
    outline: true,
    straight: true,
    target: 'aaa',
    ring: true,
    glass: { tint: 62, sheen: [24, 9, 5], dim: 1 },
    surface: 'solid',
    barPill: 'rgb(from var(--ink) r g b / .14)',
    tokens: derive('light', 'aaa', {
      bg: '#f3f0e9',
      dot: '#cbc2b4',
      panel: '#fbfaf6',
      surface2: '#ebe7de',
      ink: '#14110e',
      inkSoft: '#3f3831',
      accent: '#8a3d00',
      onAccent: '#ffffff',
      focus: '#0047b3',
      border: '#6e655a',
      cardInk: '#14110e',
      fills: {
        white: '#ffffff',
        butter: '#fdc563',
        pink: '#c59099',
        mint: '#87b24b',
        sky: '#9cd9f5',
        lilac: '#c3a7d7',
        peach: '#f3dec0',
      },
    }),
    labels: true,
    knownGaps: [],
  },
  POLAR_NIGHT_DARK,
  CRANBERRY_JAM_DARK,
  MOSS_DARK,
  POOL_DARK,
  {
    id: 'lantern-dark',
    name: 'Lantern',
    mode: 'dark',
    outline: true,
    straight: true,
    target: 'aaa',
    ring: true,
    glass: { tint: 62, sheen: [4, 1, 0], dim: 0.42 },
    surface: 'solid',
    tokens: derive('dark', 'aaa', {
      bg: '#141619',
      dot: '#3a3f46',
      panel: '#1e2125',
      surface2: '#2a2e33',
      ink: '#f4f2ee',
      inkSoft: '#cfcac2',
      accent: '#ffb547',
      onAccent: '#141619',
      focus: '#7cc0ff',
      border: '#8d939b',
      cardInk: '#101214',
      fills: {
        white: '#d9dde2',
        butter: '#f2ce9b',
        pink: '#ed8fb3',
        mint: '#74b76a',
        sky: '#7ec7f9',
        lilac: '#af9ae6',
        peach: '#d2bca4',
      },
    }),
    labels: true,
    knownGaps: [],
  },
];

// "midsummer" for midsummer-light: the name a setting stores and the class on <body> is built from
export const themeName = (t: Theme) => t.id.replace(/-(light|dark)$/, '');
export const themeClass = (t: Theme) => (themeName(t) === 'default' ? '' : `theme-${themeName(t)}`);

export const themeOf = (mode: Mode, id = 'default') =>
  THEMES.find(t => t.mode === mode && t.id === `${id}-${mode}`) ?? THEMES.find(t => t.mode === mode);
