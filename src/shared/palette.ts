// The main colours of a picture, worked out from its pixels so that a colour a reading takes from a picture doesn't rest on
// how exactly a model can see one. Pixels are grouped in OKLab, where the distance between two colours is how far apart they
// look. Nothing is random and every tie goes to the colour that came first, so a picture gives the same palette each time.

/** A colour of a picture and how much of the picture it takes, in whole percents of the pixels counted. */
export type Swatch = { hex: string; share: number };

/** Most colours a palette holds, and most pictures a reading sends one for. */
export const PALETTE_COLOURS = 5;
export const PALETTE_CARDS = 20;

// Pixels less opaque than this are not part of the picture: a cut-out's empty corners would otherwise be its main colour.
const OPAQUE = 128;
// Two groups closer than this in OKLab are one colour. Twice the 0.02 below which two colours look the same, so shades
// of one colour that the eye can just tell apart (a photo's sky, a shadowed wall) still make one entry, and well under
// the 0.1 between a background and a surface a designer would name separately.
const SAME = 0.05;
// A group with fewer percent of the pixels than this is noise (a stray highlight, an edge), not a colour of the picture.
const NOISE = 3;
const ROUNDS = 12;

type Vec = [number, number, number];
// one colour of the picture, with how many pixels have it
type Colour = { rgb: Vec; lab: Vec; n: number };
// a group of colours: the sums its centre and mean are worked out from
type Group = { rgb: Vec; lab: Vec; n: number };

const linear = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

// Björn Ottosson's OKLab, as CSS defines it
function oklab([r, g, b]: Vec): Vec {
  const lr = linear[r] ?? 0,
    lg = linear[g] ?? 0,
    lb = linear[b] ?? 0,
    l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb),
    m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb),
    s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const apart2 = (a: Vec, b: Vec) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const byte = (v: number | undefined) => Math.min(255, Math.max(0, Math.round(v ?? 0)));
// `v`, `k` times over, added into `sum`
function addTo(sum: Vec, v: Vec, k: number) {
  sum[0] += v[0] * k;
  sum[1] += v[1] * k;
  sum[2] += v[2] * k;
}
const over = ([a, b, c]: Vec, n: number): Vec => [a / n, b / n, c / n];

// The colours the opaque pixels have, in the order they first appear, and how many pixels there are in all.
function coloursOf(rgba: ArrayLike<number>) {
  const seen = new Map<number, Colour>();
  let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if ((rgba[i + 3] ?? 0) < OPAQUE) continue;
    const rgb: Vec = [byte(rgba[i]), byte(rgba[i + 1]), byte(rgba[i + 2])],
      key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2],
      have = seen.get(key);
    total++;
    if (have) have.n++;
    else seen.set(key, { rgb, lab: oklab(rgb), n: 1 });
  }
  return { colours: [...seen.values()], total };
}

// Where the groups start: the commonest colour, then again and again the colour that is both common and far from every
// centre so far, so a stray pixel doesn't take a group a real colour needs.
function seeds(colours: readonly Colour[], k: number) {
  const [first] = colours;
  if (!first) return [];
  const start = colours.reduce((top, c) => (c.n > top.n ? c : top), first),
    centres = [start.lab],
    near = colours.map(c => apart2(c.lab, start.lab));
  while (centres.length < k) {
    let at = -1,
      best = 0;
    for (const [i, c] of colours.entries()) {
      const score = c.n * (near[i] ?? 0);
      if (score > best) {
        best = score;
        at = i;
      }
    }
    const pick = colours[at];
    if (!pick) break;
    centres.push(pick.lab);
    for (const [i, c] of colours.entries()) near[i] = Math.min(near[i] ?? 0, apart2(c.lab, pick.lab));
  }
  return centres;
}

const nearest = (lab: Vec, centres: readonly Vec[]) =>
  centres.reduce((at, c, i) => (apart2(lab, c) < apart2(lab, centres[at] ?? c) ? i : at), 0);

// k-means from fixed seeds: each colour goes to its nearest centre (the first on a tie), and each centre moves to the mean
// of its colours, until none changes group or the rounds run out.
function grouped(colours: readonly Colour[], k: number): Group[] {
  let centres = seeds(colours, k),
    owner: number[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    const next = colours.map(c => nearest(c.lab, centres)),
      settled = next.every((o, i) => o === owner[i]);
    owner = next;
    if (settled) break;
    const sums = centres.map((): { lab: Vec; n: number } => ({ lab: [0, 0, 0], n: 0 }));
    for (const [i, c] of colours.entries()) {
      const s = sums[owner[i] ?? 0];
      if (!s) continue;
      addTo(s.lab, c.lab, c.n);
      s.n += c.n;
    }
    centres = centres.map((old, i): Vec => {
      const s = sums[i];
      return s?.n ? over(s.lab, s.n) : old;
    });
  }
  const groups = centres.map((): Group => ({ rgb: [0, 0, 0], lab: [0, 0, 0], n: 0 }));
  for (const [i, c] of colours.entries()) {
    const g = groups[owner[i] ?? 0];
    if (!g) continue;
    addTo(g.rgb, c.rgb, c.n);
    addTo(g.lab, c.lab, c.n);
    g.n += c.n;
  }
  return groups.filter(g => g.n > 0);
}

const middle = (g: Group) => over(g.lab, g.n);

// The two closest groups that are closer than SAME become one, again and again until none are.
function merged(groups: Group[]) {
  const all = [...groups];
  for (;;) {
    let best = SAME * SAME,
      into = -1,
      from = -1;
    for (const [i, a] of all.entries())
      for (const [j, b] of all.entries()) {
        const gap = j > i ? apart2(middle(a), middle(b)) : Infinity;
        if (gap < best) {
          best = gap;
          into = i;
          from = j;
        }
      }
    const keep = all[into],
      gone = all[from];
    if (!keep || !gone) return all;
    addTo(keep.rgb, gone.rgb, 1);
    addTo(keep.lab, gone.lab, 1);
    keep.n += gone.n;
    all.splice(from, 1);
  }
}

const channel = (sum: number, n: number) =>
  Math.round(sum / n)
    .toString(16)
    .padStart(2, '0');
const hexOf = ({ rgb: [r, g, b], n }: Group) => `#${channel(r, n)}${channel(g, n)}${channel(b, n)}`;

/** The main colours of a picture, from its RGBA pixels (a canvas's `getImageData().data`): at most `max`, largest first,
 *  each the mean colour of the pixels it stands for, with the whole percent of the counted pixels it takes. Pixels that
 *  are mostly transparent are not counted. Colours that look alike are one, and one under 3% of the pixels is left out,
 *  so the shares needn't add up to 100. A picture with nothing opaque in it has none. */
export function paletteOf(rgba: ArrayLike<number>, max = PALETTE_COLOURS): Swatch[] {
  const { colours, total } = coloursOf(rgba);
  if (!total || max < 1) return [];
  // room for more groups than colours are kept, so a minor colour has a group of its own before the clean-up
  const groups = merged(grouped(colours, Math.max(8, max * 2)));
  return groups
    .filter(g => g.n * 100 >= total * NOISE)
    .map(g => ({ hex: hexOf(g), n: g.n }))
    .sort((a, b) => b.n - a.n || (a.hex < b.hex ? -1 : a.hex > b.hex ? 1 : 0))
    .slice(0, max)
    .map(({ hex, n }) => ({ hex, share: Math.round((100 * n) / total) }));
}
