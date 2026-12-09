// Fills in the tokens a theme doesn't choose. A theme sets what someone picked: its board and panel, its ink, its accent
// and the seven card fills. Everything else is worked out from those by rules, so the contrast the theme promises holds
// for the derived colours too: text and status colours are moved in lightness until they read, and the rest are mixes.
import {
  bestInk,
  contrast,
  hexOfOklch,
  luminance,
  mixHex,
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
};

// a card's quieter text and its placeholders: its own ink eased towards its fill, so they read on that card whichever theme it is in
export const quiet = (ink: string, fill: string) => ({ soft: mixHex(ink, fill, 0.2), faint: mixHex(ink, fill, 0.5) });

// the boundary of an input or a toggle: the decorative border if it already reads at the target against the panel,
// otherwise the colour on the line from the panel to the ink that first does
export function strongBorder(border: string, ink: string, panel: string, target: Target) {
  const need = NON_TEXT[target];
  if (contrast(border, panel) >= need) return border;
  for (let i = 1; i <= 100; i++) {
    const mix = mixHex(panel, ink, i / 100);
    if (contrast(mix, panel) >= need) return mix;
  }
  return ink;
}

// the text on a status colour: the panel or the ink, whichever reads better on the weakest of the three
export function onStatusOf(ink: string, panel: string, statuses: string[]) {
  const weakest = (text: string) => Math.min(...statuses.map(s => contrast(text, s)));
  return weakest(panel) >= weakest(ink) ? panel : ink;
}

// How far the hover of a destructive button moves from its fill, in OKLCH lightness, away from its label.
const DANGER_STEP = 0.06;

// What a destructive button wears (#632): the label that reads best on the status red, the fill, which is the red itself
// when the label holds the target on it with 0.1 to spare and else its lightness moved away from the label (darker for a
// light one, lighter for a dark one) until it does, and the hover, one step further the same way, so the label gains
// contrast on hover where a mix toward it would lose it. `inks` are the theme's candidates for the label.
export function dangerOf(danger: string, target: Target, inks: string[]) {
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
export function onSoftOf(soft: string, target: Target, inks: string[]) {
  const all = [...inks, '#000000', '#ffffff'];
  return all.find(i => contrast(i, soft) >= TEXT[target]) ?? bestInk(soft, all);
}

// the on switch's handle and the check on it (#653): the handle is the soft accent's own hue and chroma, dropped 0.32 in
// lightness (to 0.44 at most) so it stands out of the track, and moved on until it reads at the target if that wasn't
// enough; the check is white when white reads on the handle, else whichever of `inks` and black reads best. `inks` is
// the theme's ink and panel
export function switchOf(accentSoft: string, target: Target, inks: string[]) {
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
export function segOf(inkSoft: string, surface2: string, target: Target) {
  const need = TEXT[target],
    segInk = contrast(inkSoft, surface2) >= need ? inkSoft : readableShade(inkSoft, [surface2], need);
  return { segInk };
}

export function derive(mode: Mode, target: Target, c: Chosen): Tokens {
  const text = TEXT[target],
    on = [c.panel, c.bg],
    // a status colour has a hue and a chroma of its own; only its lightness is solved, against the panel and the board
    status = (hue: number, chroma: number) => readableShade(solidOklch(0.6, chroma, hue), on, text),
    [danger, warn, ok] = [status(25, 0.15), status(70, 0.14), status(150, 0.12)],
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
    accentTint: mixHex(c.accent, '#ffffff', 0.5),
    accentWash: mixHex(c.accent, '#ffffff', 0.7),
    accentMid: mixHex(c.accent, '#000000', 0.07),
    onAccent: c.onAccent,
    onPastel: c.cardInk,
    focus: c.focus,
    danger,
    warn,
    ok,
    onStatus: onStatusOf(c.ink, c.panel, [danger, warn, ok]),
    ...dangerOf(danger, target, [c.ink, c.panel, '#ffffff']),
    border: c.border,
    borderStrong: strongBorder(c.border, c.ink, c.panel, target),
    pen: c.ink,
    rec: '#ff5a6e',
    snow: '#ffffff',
    shade: '#000000',
    // a link in a note is the accent, moved until it reads on that card's own fill
    cards: Object.fromEntries(
      Object.entries(c.fills).map(([key, fill]) => {
        const ink = c.inks?.[key] ?? c.cardInk;
        return [
          key,
          {
            fill,
            ink,
            ...quiet(ink, fill),
            link: readableShade(c.accent, [fill], text),
            deep: vividShade(fill, 1.6, [c.panel], 3),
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
    reads: contrast(onAccent, accent) >= TEXT[target],
  };
}
