// Fills in the tokens a theme doesn't choose. A theme sets what someone picked: its board and panel, its ink, its accent
// and the seven card fills. Everything else is worked out from those by rules, so the contrast the theme promises holds
// for the derived colours too: text and status colours are moved in lightness until they read, and the rest are mixes.
import {
  apart,
  bestInk,
  contrast,
  hexOfOklch,
  luminance,
  mixHex,
  mixOklab,
  oklchOf,
  readableShade,
  solidOklch,
  vividShade,
} from '../ui/color.ts';
import type { Mode, Target, Tokens } from './themes.ts';

export const TEXT: Record<Target, number> = { aa: 4.5, aaa: 7 };
export const NON_TEXT: Record<Target, number> = { aa: 3, aaa: 4.5 };
// below about 0.02 two colours look the same; the accessible themes keep three times that
export const APART: Record<Target, number> = { aa: 0.02, aaa: 0.06 };

export type Chosen = Pick<
  Tokens,
  'bg' | 'dot' | 'panel' | 'surface2' | 'ink' | 'inkSoft' | 'accent' | 'onAccent' | 'focus' | 'border'
> & {
  cardInk: string;
  fills: Record<string, string>;
  // a card that doesn't use the card ink, like Default dark's Snow, which is dark with light text
  inks?: Record<string, string>;
  // a card whose link is not the accent moved until it reads, like Default dark's Snow, whose link is the accent tint so a
  // dark Snow note and the doc's dark page draw links alike
  links?: Record<string, string>;
};

// a card's quieter text and its placeholders: its own ink eased towards its fill, so they read on that card whichever theme it is in
const quiet = (ink: string, fill: string) => ({ soft: mixHex(ink, fill, 0.2), faint: mixHex(ink, fill, 0.5) });

// the darkest ink a theme may put on a bright fill, for a label that none of its own inks reads on
const DARK_INK = '#14110e';

// the label on the focus colour, which the chosen chips of the selection bar are filled with (--select): whichever of the
// theme's ink, its panel, white and a dark ink reads best on it
const onSelectOf = (select: string, inks: string[]) => bestInk(select, [...inks, '#ffffff', DARK_INK]);

// How far the hover of a destructive button moves from its fill, in OKLCH lightness, away from its label.
const DANGER_STEP = 0.06;

// What a destructive button wears (#632): the label that reads best on the status red, the fill, which is the red itself
// when the label holds the target on it with 0.1 to spare and else its lightness moved away from the label (darker for a
// light one, lighter for a dark one) until it does, and the hover, one step further the same way, so the label gains
// contrast on hover where a mix toward it would lose it. `inks` are the theme's candidates for the label.
function dangerOf(danger: string, target: Target, inks: string[]) {
  const need = TEXT[target] + 0.1,
    onDanger = bestInk(danger, inks),
    sign = luminance(onDanger) < luminance(danger) ? 1 : -1,
    [L, C, H] = oklchOf(danger),
    at = (lightness: number) => hexOfOklch([Math.min(1, Math.max(0, lightness)), C, H]);
  let dangerFill = sign > 0 ? at(1) : at(0);
  for (let i = 0; i <= 100; i++) {
    const fill = i ? at(L + sign * i * 0.01) : danger;
    if (contrast(onDanger, fill) >= need) {
      dangerFill = fill;
      break;
    }
  }
  return { onDanger, dangerFill, dangerHover: at(oklchOf(dangerFill)[0] + sign * DANGER_STEP) };
}

// the ink on the soft accent, which Myra's send and stop button and the phone's Unsorted count are filled with: the first
// of the theme's inks that reads as text, else whichever of them, black and white reads best; a dark theme's card ink is
// light, so on Polar Night's pale mint it was 1.3:1 (#607)
function onSoftOf(soft: string, target: Target, inks: string[]) {
  const all = [...inks, '#000000', '#ffffff'];
  return all.find(i => contrast(i, soft) >= TEXT[target]) ?? bestInk(soft, all);
}

// the on switch's handle and the check on it (#653): the handle is the soft accent's own hue and chroma, dropped 0.32 in
// lightness (to 0.44 at most) so it stands out of the track, and moved on until it reads at the target if that wasn't
// enough; the check is white when white reads on the handle, else whichever of `inks` and black reads best. `inks` is
// the theme's ink and panel
function switchOf(accentSoft: string, target: Target, inks: string[]) {
  const need = NON_TEXT[target],
    [L, C, H] = oklchOf(accentSoft),
    formula = hexOfOklch([Math.max(0, Math.min(0.44, L - 0.32)), C, H]),
    tglOnHandle = contrast(formula, accentSoft) >= need ? formula : readableShade(formula, [accentSoft], need),
    tglCheck =
      contrast('#ffffff', tglOnHandle) >= TEXT.aa ? '#ffffff' : bestInk(tglOnHandle, [...inks, '#000000', '#ffffff']);
  return { tglOnHandle, tglCheck };
}

// the unselected labels of a segmented control (#658): the soft ink when it reads as text on the group's track, else the
// nearest shade of it that does
function segOf(inkSoft: string, surface2: string, target: Target) {
  const need = TEXT[target],
    segInk = contrast(inkSoft, surface2) >= need ? inkSoft : readableShade(inkSoft, [surface2], need);
  return { segInk };
}

// the accent's own shade that holds the non-text target against the panel: a raised look fills a switch, a slider and a chosen
// tab from the accent to this, so the fill that shows a state still holds 3:1 where it ends (#1041)
const markOf = (accent: string, panel: string, target: Target) => readableShade(accent, [panel], NON_TEXT[target]);

// The edge of a text field in a raised look (#1041): the theme's own border colour moved in lightness until it holds the non-text
// target against the panel, since the field's soft inset shadow is no boundary a person can see (WCAG 1.4.11)
const fieldEdgeOf = (border: string, panel: string, target: Target) => readableShade(border, [panel], NON_TEXT[target]);

// How far the main action's gradient may lighten the accent, as a share of white (#1041): the soft mockups fill a main action from
// the accent mixed 30% toward white at the top left to the accent at the bottom right
const GLOW_MAX = 0.3;

// The light end of that gradient: the accent mixed in OKLab toward white by the largest share up to GLOW_MAX that keeps the
// label at the text target. A dark label gains from white and takes all of it; a light one, such as Midsummer's white on its
// terracotta, loses and gets what its margin leaves, which is little or none.
const glowOf = (accent: string, onAccent: string, target: Target) => {
  // an accent its label does not read on is flagged in Settings, and has no gradient to hold
  if (contrast(onAccent, accent) < TEXT[target]) return accent;
  for (let share = GLOW_MAX; share > 0; share = Math.round((share - 0.01) * 100) / 100) {
    const glow = mixOklab(accent, '#ffffff', share);
    if (contrast(onAccent, glow) >= TEXT[target]) return glow;
  }
  return accent;
};

// How far a main action darkens under the pointer, as a share of black, at most (#1041): enough that its fill is told from its
// rest by 1.2:1 or more in every raised theme
const DIM_MAX = 10;

// The share (a percentage, written for color-mix) the gradient may darken by on hover with its label still at the text target.
// A light label gains from the black and takes all of it; a dark one takes what its margin leaves.
const dimOf = (accent: string, onAccent: string, target: Target) => {
  for (let percent = DIM_MAX; percent > 0; percent--)
    if (contrast(onAccent, mixOklab(accent, '#000000', percent / 100)) >= TEXT[target]) return `${percent}%`;
  return '0%';
};

// The colour of a Splash card's splash is its deep mark, and on a light board its colour is turned up to at least DOT_CHROMA first, so
// butter reads as butter and not olive once it is darkened to hold against the board. A dark board's dots are light
// pastels that read as they are. Snow has a colour of its own (snowSplash), and peach is the near-grey colour of the set, which turned up
// would read as a second butter.
const DOT_CHROMA = 0.12;
const dotHue = (mode: Mode, key: string, deep: string) => {
  const [L, C, H] = oklchOf(deep);
  return mode === 'dark' || key === 'peach' ? deep : hexOfOklch([L, Math.max(C, DOT_CHROMA), H]);
};

// How far Snow's splash stands from the panel it is drawn on, in OKLab
export const SPLASH_APART = 0.09;
// and how much of the soft ink goes into the panel where Snow's own white doesn't
const SNOW_SHADE = 0.35;

// The colour of a Snow card's splash, and a doc's: its own white on a panel tinted enough to show it, and else a shade of the panel
const snowSplash = (mode: Mode, snow: string, panel: string, inkSoft: string) =>
  mode === 'light' && apart(snow, panel, 'typical') >= SPLASH_APART ? snow : mixOklab(panel, inkSoft, SNOW_SHADE);

export function derive(mode: Mode, target: Target, c: Chosen): Tokens {
  const text = TEXT[target],
    on = [c.panel, c.bg],
    // a status colour has a hue and a chroma of its own; only its lightness is solved, against the panel and the board
    status = (hue: number, chroma: number) => readableShade(solidOklch(0.6, chroma, hue), on, text),
    [danger, ok] = [status(25, 0.15), status(150, 0.12)],
    accentSoft = mixHex(c.accent, mode === 'dark' ? c.ink : c.panel, 0.3);
  return {
    bg: c.bg,
    dot: c.dot,
    panel: c.panel,
    surface2: c.surface2,
    ink: c.ink,
    inkSoft: c.inkSoft,
    inkFaint: mixHex(c.inkSoft, c.panel, 0.5),
    inkInverse: c.panel,
    blush: mixHex(c.panel, c.accent, mode === 'dark' ? 0.16 : 0.12),
    accent: c.accent,
    accentSoft,
    onAccentSoft: onSoftOf(accentSoft, target, [c.cardInk, c.onAccent, c.ink, c.panel]),
    ...switchOf(accentSoft, target, [c.ink, c.panel]),
    ...segOf(c.inkSoft, c.surface2, target),
    accentDeep: mixHex(c.accent, '#000000', 0.35),
    accentText: readableShade(c.accent, on, text),
    accentMark: markOf(c.accent, c.panel, target),
    accentGlow: glowOf(c.accent, c.onAccent, target),
    accentDim: dimOf(c.accent, c.onAccent, target),
    fieldEdge: fieldEdgeOf(c.border, c.panel, target),
    accentTint: mixHex(c.accent, '#ffffff', 0.5),
    accentWash: mixHex(c.accent, '#ffffff', 0.7),
    accentMid: mixHex(c.accent, '#000000', 0.07),
    onAccent: c.onAccent,
    onPastel: c.cardInk,
    focus: c.focus,
    onSelect: onSelectOf(c.focus, [c.ink, c.panel]),
    danger,
    ok,
    ...dangerOf(danger, target, [c.ink, c.panel, '#ffffff']),
    border: c.border,
    pen: c.ink,
    rec: '#ff5a6e',
    snow: '#ffffff',
    shade: '#000000',
    // a link in a note is the accent, moved until it reads on that card's own fill
    cards: Object.fromEntries(
      Object.entries(c.fills).map(([key, fill]) => {
        const ink = c.inks?.[key] ?? c.cardInk,
          deep = vividShade(fill, 1.6, [c.panel], 3);
        return [
          key,
          {
            fill,
            ink,
            ...quiet(ink, fill),
            link: c.links?.[key] ?? readableShade(c.accent, [fill], text),
            deep,
            dot:
              key === 'white'
                ? snowSplash(mode, fill, c.panel, c.inkSoft)
                : readableShade(dotHue(mode, key, deep), [c.bg], NON_TEXT[target]),
          },
        ];
      }),
    ),
  };
}

// An accent someone picked over a theme gets its text colours the way the theme's own do, so the promise holds wherever
// it can: the theme's ink, or its panel or white, whichever reads best on it. `reads` is false when none reaches the
// target, and Settings says so.
export function accentOver(t: Tokens, target: Target, accent: string) {
  const onAccent = bestInk(accent, [t.ink, t.inkInverse, t.snow]);
  return {
    onAccent,
    accentText: readableShade(accent, [t.panel, t.bg], TEXT[target]),
    accentMark: markOf(accent, t.panel, target),
    accentGlow: glowOf(accent, onAccent, target),
    accentDim: dimOf(accent, onAccent, target),
    reads: contrast(onAccent, accent) >= TEXT[target],
  };
}
