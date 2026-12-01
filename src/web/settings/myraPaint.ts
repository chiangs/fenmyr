import type { GooColors } from '../goo.ts';
import { contrast, hexOfOklch, luminance, mixOklab, muteHex, oklchOf } from '../ui/color.ts';
import type { Target } from './themes.ts';

// Myra's colour as the five values the page paints with: her body, her light shade (a chat bubble), her edge, the ink on
// the light shade, and the text of the cursor's name tag on her body
export type MyraPaint = { myra: string; light: string; deep: string; onLight: string; onMyra: string };
export const MYRA_VARS: Record<keyof MyraPaint, string> = {
  myra: '--myra',
  light: '--myra-light',
  deep: '--myra-deep',
  onLight: '--on-myra-light',
  onMyra: '--on-myra',
};

const INK = '#1d1a16';
const NEED: Record<Target, number> = { aa: 4.5, aaa: 7 };
// a code span inside her bubble sits on the shade with this much ink mixed in
const CHIP = 0.08;

// her shade, lighter in 0.01 steps of OKLCH lightness (same chroma and hue) until the ink reads on it and on its chip
function lightShade(shade: string, target: Target) {
  const [L, C, H] = oklchOf(shade),
    reads = (h: string) => contrast(INK, h) >= NEED[target] && contrast(INK, mixOklab(h, INK, CHIP)) >= NEED[target];
  for (let i = 0; i <= 100; i++) {
    const h = i ? hexOfOklch([Math.min(1, L + i * 0.01), C, H]) : shade;
    if (reads(h)) return h;
  }
  return '#ffffff';
}

export function myraPaint(c: GooColors, target: Target, muted: boolean): MyraPaint {
  const soft = muted ? muteHex : (hex: string) => hex,
    body = soft(c.B);
  return {
    myra: body,
    light: lightShade(soft(c.S), target),
    deep: soft(c.D),
    onLight: INK,
    onMyra: luminance(body) > 0.4 ? '#3d3640' : '#ffffff',
  };
}
