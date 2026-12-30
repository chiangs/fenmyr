// The themes whose panels are raised: opaque, in the board's own colour, lit from the top left (Theme.surface). themes.ts lists
// them with the others, and tools/themes-css.ts writes the light and the shade they are drawn with.

import { DEFAULT_BOARD } from '../../shared/defaultBoard.ts';
import { mixHex } from '../ui/color.ts';
import { DARK_FILLS } from './cardFills.ts';
import { type Chosen, derive } from './derive.ts';
import type { Mode, Theme } from './themes.ts';

// the accent of Default and Fog, in light and in dark
const AMBER = '#e88a24';

// every raised theme promises AA and draws its glass the way its mode's other themes do, which a raised surface then
// replaces with its own light and shade
const raised = (id: string, name: string, mode: Mode, chosen: Chosen, barPill?: string): Theme => ({
  id,
  name,
  mode,
  outline: false,
  straight: false,
  target: 'aa',
  ring: false,
  glass: mode === 'light' ? { tint: 62, sheen: [24, 9, 5], dim: 1 } : { tint: 60, sheen: [4, 1, 0], dim: 0.42 },
  surface: 'raised',
  ...(barPill ? { barPill } : {}),
  tokens: derive(mode, 'aa', chosen),
  labels: false,
  knownGaps: [],
});

// Its quiet hover (the blush, the panel with 12% amber in it) shows against a control from 0.02 away in OKLab: surface2 is
// 0.0216 from it, and the selection bar's resting wash is ink at 7.5%, which is 0.0234, where the mode's own wash was 0.0184
export const DEFAULT_LIGHT = raised(
  'default-light',
  'Default',
  'light',
  {
    bg: DEFAULT_BOARD.light,
    dot: '#d9d0c5',
    panel: DEFAULT_BOARD.light,
    surface2: '#e0dad3',
    ink: '#3b342d',
    inkSoft: '#6b6156',
    accent: AMBER,
    onAccent: '#2a1a10',
    focus: '#0087eb',
    border: '#cdc2b5',
    cardInk: '#3b342d',
    fills: {
      white: '#fffcf8',
      butter: '#ffe3bd',
      pink: '#ffd7d3',
      mint: '#e2eed0',
      sky: '#d6e8fb',
      lilac: '#ece0ec',
      peach: '#f1ebe2',
    },
  },
  'rgb(from var(--ink) r g b / .075)',
);

// The amber is a little lighter than in the light look, which is what the zoom percentage needs to stay 4.5:1 on its pill when
// the pointer is over it
const DARK_AMBER = '#eb8d28';

export const DEFAULT_DARK = raised('default-dark', 'Default', 'dark', {
  bg: DEFAULT_BOARD.dark,
  dot: '#3f3833',
  panel: DEFAULT_BOARD.dark,
  surface2: '#37312c',
  ink: '#f1ebe4',
  inkSoft: '#b5aa9e',
  accent: DARK_AMBER,
  onAccent: '#1d1410',
  focus: '#3aa6ff',
  border: '#4a423b',
  cardInk: '#26211c',
  fills: { ...DARK_FILLS, white: '#3d362f' },
  inks: { white: '#eee8e0' },
  links: { white: mixHex(DARK_AMBER, '#ffffff', 0.5) },
});

export const MIDSUMMER_LIGHT = raised('midsummer-light', 'Midsummer', 'light', {
  bg: '#e4e9e1',
  dot: '#ccd5c5',
  panel: '#e4e9e1',
  surface2: '#dce2d8',
  ink: '#24302a',
  inkSoft: '#505f56',
  accent: '#c4502a',
  onAccent: '#ffffff',
  focus: '#2464ca',
  border: '#c0c9bb',
  cardInk: '#24302a',
  fills: {
    white: '#ffffff',
    butter: '#f6d39d',
    pink: '#f9b5c7',
    mint: '#a6d6a8',
    sky: '#c1e3fd',
    lilac: '#d0c7ef',
    peach: '#ecdfc8',
  },
});

export const POLAR_NIGHT_DARK = raised('polar-night-dark', 'Polar Night', 'dark', {
  bg: '#1e2a38',
  dot: '#2c3a4a',
  panel: '#1e2a38',
  surface2: '#243243',
  ink: '#e6edf3',
  inkSoft: '#a9b6c3',
  accent: '#6fe0c0',
  onAccent: '#0e1621',
  focus: '#8ab4ff',
  border: '#334357',
  cardInk: '#eef2f6',
  fills: {
    white: '#2b3644',
    butter: '#6b4b16',
    pink: '#743f4a',
    mint: '#235448',
    sky: '#13568a',
    lilac: '#5b3f74',
    peach: '#4a4034',
  },
});

export const FOG_LIGHT = raised('fog-light', 'Fog', 'light', {
  bg: '#e8eaec',
  dot: '#cdd2d7',
  panel: '#e8eaec',
  surface2: '#dfe2e5',
  ink: '#24272b',
  inkSoft: '#596069',
  accent: AMBER,
  onAccent: '#24160e',
  focus: '#0089ed',
  border: '#c3c8ce',
  cardInk: '#3b342d',
  fills: {
    white: '#fbfbfa',
    butter: '#ffe3bd',
    pink: '#ffd7d3',
    mint: '#e2eed0',
    sky: '#d6e8fb',
    lilac: '#ece0ec',
    peach: '#f1ebe2',
  },
});

export const FOG_DARK = raised('fog-dark', 'Fog', 'dark', {
  bg: '#1c1e22',
  dot: '#2a2d32',
  panel: '#1c1e22',
  surface2: '#24262b',
  ink: '#eef0f2',
  inkSoft: '#b8bfc7',
  accent: AMBER,
  onAccent: '#1d1410',
  focus: '#3aa6ff',
  border: '#35393f',
  cardInk: '#26211c',
  fills: { ...DARK_FILLS, white: '#38332d' },
  inks: { white: '#eee8e0' },
});

// The tinted themes (#1347): a board of real colour, with words near black or near white in its hue.
// tests/tintedThemes.ts holds how strong a ground may be and what has to stand out on it.

// Default's fills with a quarter more chroma, except Snow, and with Lingonberry turned to a rose: Default's is the colour of
// the two Cranberry grounds, so its cards would vanish on them. Pool wears them too
const TINTED_LIGHT_FILLS = {
  white: '#fffcf8',
  butter: '#ffe2b2',
  pink: '#ffc9d8',
  mint: '#e0efca',
  sky: '#d2e9ff',
  lilac: '#eedfee',
  peach: '#f2ebe0',
};

// The accent of these two is as near black as it can be: a main action darkens by at most 10% under the pointer, and on a
// darker one that would not show. Any greyer, and Chrome would drop its hue and paint the mixes made from it pink (isGrey)
export const CRANBERRY_CREAM_LIGHT = raised('cranberry-cream-light', 'Cranberry Cream', 'light', {
  bg: '#f7d5cc',
  dot: '#e0bfb6',
  panel: '#f7d5cc',
  surface2: '#edccc3',
  ink: '#1c110e',
  inkSoft: '#4c3832',
  accent: '#483731',
  onAccent: '#fff6ea',
  focus: '#0061c2',
  border: '#c5aea8',
  cardInk: '#3b342d',
  fills: TINTED_LIGHT_FILLS,
});

export const CRANBERRY_JAM_LIGHT = raised('cranberry-jam-light', 'Cranberry Jam', 'light', {
  bg: '#fab9a7',
  dot: '#e2a292',
  panel: '#fab9a7',
  surface2: '#f0af9e',
  ink: '#1c110e',
  inkSoft: '#4c3832',
  accent: '#483731',
  onAccent: '#fff6ea',
  focus: '#0061c2',
  border: '#c2968a',
  cardInk: '#3b342d',
  fills: TINTED_LIGHT_FILLS,
});

// Pool's light twin, a deeper ground than the Cranberry ones: at their lightness a teal reads as a pale sky. Words hold a little less on it for
// that (tests/tintedThemes.ts), and its accent is a dark teal, as theirs is a charcoal
export const POOL_LIGHT = raised('pool-light', 'Pool', 'light', {
  bg: '#6fc4d1',
  dot: '#55acb8',
  panel: '#6fc4d1',
  surface2: '#64bac7',
  ink: '#01161a',
  inkSoft: '#153d43',
  accent: '#17424d',
  onAccent: '#effafc',
  focus: '#0051b8',
  border: '#5b97a0',
  cardInk: '#3b342d',
  fills: TINTED_LIGHT_FILLS,
});

export const CRANBERRY_JAM_DARK = raised('cranberry-jam-dark', 'Cranberry Jam', 'dark', {
  bg: '#401e15',
  dot: '#533026',
  panel: '#401e15',
  surface2: '#49271e',
  ink: '#f6ece9',
  inkSoft: '#cdb8b3',
  accent: DARK_AMBER,
  onAccent: '#1d1410',
  focus: '#7cc0ff',
  border: '#583e37',
  cardInk: '#26211c',
  fills: { ...DARK_FILLS, white: '#483631' },
  inks: { white: '#eee8e0' },
});

export const MOSS_DARK = raised('moss-dark', 'Moss', 'dark', {
  bg: '#1a2517',
  dot: '#2b3728',
  panel: '#1a2517',
  surface2: '#232e1f',
  ink: '#ebf0e9',
  inkSoft: '#b6c2b2',
  accent: DARK_AMBER,
  onAccent: '#1d1410',
  focus: '#7cc0ff',
  border: '#384035',
  cardInk: '#26211c',
  fills: { ...DARK_FILLS, white: '#2f352d' },
  inks: { white: '#eee8e0' },
});

export const POOL_DARK = raised('pool-dark', 'Pool', 'dark', {
  bg: '#003038',
  dot: '#0c424b',
  panel: '#003038',
  surface2: '#003941',
  ink: '#e6f1f3',
  inkSoft: '#acc2c7',
  accent: DARK_AMBER,
  onAccent: '#1d1410',
  focus: '#7cc0ff',
  border: '#2b4b51',
  cardInk: '#26211c',
  fills: { ...DARK_FILLS, white: '#293f43' },
  inks: { white: '#eee8e0' },
});
