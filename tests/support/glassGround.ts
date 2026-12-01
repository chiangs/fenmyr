// What is behind the ink on a frosted glass surface, worked out as Chrome paints it (web/style.css, "The glass (#589)"): the
// board behind is blurred, then run through the filters of ::before (saturate and brightness), then through ::after's own
// blur, then the surface's fill is laid over it at the tint, then the white highlight over that. Chrome blends these in the
// encoded sRGB values, not in linear light, so this does too. The board behind a surface is taken as one flat colour, whose
// blur is itself.
import type { Rgb } from '../../src/web/ui/color.ts';

export type Glass = {
  // computed backdrop-filter of ::before and ::after
  seeBefore: string;
  seeAfter: string;
  fill: Rgb;
  // the highlight's colour, and its three stops from the top left to the bottom right, 0 to 1
  snow: Rgb;
  sheen: [number, number, number];
  // the part of the fill kept, 0 to 1
  tint: number;
};

// the highlight is a 135 degree gradient, so a point x, y of a w by h surface is (x + y) / (w + h) of the way along it; its
// three stops sit at these places
const SHEEN_AT = [0, 0.42, 1] as const;

const clamp = (n: number) => Math.min(255, Math.max(0, n));

// a CSS number or a percentage, as a number: saturate(1.8) and saturate(180%) are one value
const amount = (text: string) => (text.endsWith('%') ? Number.parseFloat(text) / 100 : Number.parseFloat(text));

// backdrop-filter as the page reports it, run on one flat colour. It refuses a function it has not been taught, so a new
// effect in the stylesheet fails the test instead of passing unseen.
function filtered(rgb: Rgb, css: string): Rgb {
  let [r, g, b] = rgb;
  let rest = css.trim();
  if (rest === 'none') return [r, g, b];
  while (rest) {
    const m = /^([\w-]+)\(([^)]*)\)\s*/.exec(rest);
    if (!m) throw new Error(`glassGround: cannot read "${rest}" in the backdrop filter "${css}"`);
    const [whole = '', fn = '', arg = ''] = m;
    rest = rest.slice(whole.length);
    if (fn === 'blur') continue;
    const k = amount(arg);
    if (!Number.isFinite(k)) throw new Error(`glassGround: no amount in ${fn}(${arg}) in "${css}"`);
    if (fn === 'brightness') {
      [r, g, b] = [clamp(r * k), clamp(g * k), clamp(b * k)];
    } else if (fn === 'saturate') {
      [r, g, b] = [
        clamp((0.213 + 0.787 * k) * r + (0.715 - 0.715 * k) * g + (0.072 - 0.072 * k) * b),
        clamp((0.213 - 0.213 * k) * r + (0.715 + 0.285 * k) * g + (0.072 - 0.072 * k) * b),
        clamp((0.213 - 0.213 * k) * r + (0.715 - 0.715 * k) * g + (0.072 + 0.928 * k) * b),
      ];
    } else throw new Error(`glassGround: the backdrop filter "${css}" has ${fn}(), which this test does not know`);
  }
  return [r, g, b];
}

// `top` laid over `below` at `alpha`
export const over = (top: Rgb, alpha: number, below: Rgb): Rgb => [
  top[0] * alpha + below[0] * (1 - alpha),
  top[1] * alpha + below[1] * (1 - alpha),
  top[2] * alpha + below[2] * (1 - alpha),
];

// the highlight's strength a fraction of the way from the top left to the bottom right
export function sheenAt(sheen: Glass['sheen'], t: number): number {
  const [a = 0, b = 0, c = 0] = sheen;
  return t <= SHEEN_AT[1] ? a + ((b - a) * t) / SHEEN_AT[1] : b + ((c - b) * (t - SHEEN_AT[1])) / (1 - SHEEN_AT[1]);
}

// what a flat board colour looks like through the glass, at one strength of the highlight
export function through(g: Glass, board: Rgb, sheen: number): Rgb {
  const seen = filtered(filtered(board, g.seeBefore), g.seeAfter);
  return over(g.snow, sheen, over(g.fill, g.tint, seen));
}
