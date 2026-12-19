import type { Hours } from '../engine/flow.ts';
import { nearest, type Over } from '../engine/overRuns.ts';
import { yAxis } from './simLines.ts';
import { hoursIn, quantity, rangeText, timeText, type Unit, unitFor } from './simTime.ts';

// The typical time of each run, drawn one by one as a strip of dots above the middle run's figure, so that no one figure is
// read as the answer (Hullman et al. 2015). It is a quantile dotplot (Kay et al. 2016): of 100 runs in the order of their
// typical time, the 20 dots are the 3rd, the 8th and so on to the 98th, the middle run of each five, so that each dot stands
// for a twentieth of the runs, as many dots lie each side of the middle run as runs do, and the quickest and slowest runs
// weigh no more than the others. The dots sit on a scale from 0, the same for every strip set side by side, stacked where
// they would touch, with the middle run and the target marked by lines that their own words name. Pure, so Node can read it.

export const DOTS = 20;

type Times = Over['finished'];

/** The `n` of `sorted` that a strip of dots shows: for the i-th dot, the least that (i − ½) in n of them are no more than, by
 *  the nearest rank the ranges are taken by; every one of them when there are no more than `n`. */
export function dotValues(sorted: readonly number[], n = DOTS): number[] {
  if (sorted.length <= n) return [...sorted];
  return Array.from({ length: n }, (_, i) => nearest(sorted, ((i + 0.5) * 100) / n) ?? 0);
}

/** A strip: the typical time of each run it shows, the middle run's, and the same in words for a screen reader. */
export type Dots = { values: Hours[]; middle: Hours; words: string };

/** The strip of the typical times in `times`, told in `unit`, out of `runs`, the runs made; none when no run has one. A
 *  run with no case of the kind has no typical time, so the strip is then of the runs that have. */
export function dotsOf(times: Times, unit: Unit, runs: number, target?: Hours): Dots | undefined {
  const { typicals, typical } = times;
  if (!typicals || !typical || typicals.length === 0) return undefined;
  const values = dotValues(typicals);
  const n = values.length;
  const counted = typicals.length;
  const whose =
    n === counted
      ? counted === runs
        ? `The ${n} runs`
        : `The ${n} runs that have a time to give`
      : counted === runs
        ? `${n} of ${runs} runs`
        : `${n} of the ${counted} runs that have a time to give`;
  const span = rangeText(values[0] ?? 0, values.at(-1) ?? 0, unit);
  const spread = span.includes(' to ')
    ? `from ${span}, half of them within ${timeText(typical.middle, unit)}`
    : `all ${span}`;
  const aim = target === undefined ? '' : `, against a target of ${timeText(target)}`;
  return { values, middle: typical.middle, words: `${whose}, one dot each: ${spread}${aim}.` };
}

/** The scale of strips set side by side: from 0 to a round number of the unit its longest time reads in, at or past every
 *  dot, with a round step between its ticks. It reaches the target too, which it then marks (`aim`), unless the target is
 *  more than twice the slowest dot, which would crowd every dot into the first part of it. */
export type Scale = { top: Hours; ticks: Hours[]; unit: Unit; aim?: Hours };

const FAR = 2;

export function scaleOf(strips: readonly (readonly Hours[])[], target?: Hours): Scale {
  const slowest = Math.max(0, ...strips.flat());
  const aim = target !== undefined && target <= FAR * slowest ? target : undefined;
  const most = Math.max(slowest, aim ?? 0);
  const unit = unitFor(most);
  const per = hoursIn(unit);
  const { top, ticks } = yAxis(most / per);
  return { top: top * per, ticks: ticks.map(t => t * per), unit, ...(aim === undefined ? {} : { aim }) };
}

// the least width of a bin of dots, the dots' radius, the most a stack of them rises (12 dots, past which they are drawn
// smaller, so that the runs of a change that are all about as quick don't make a tower), and about how wide a character of
// a label is at 11 px with the least room beside it
const BIN = 10;
const RADIUS = 4;
const MOST_HIGH = 12 * (2 * RADIUS + 1);
const CHAR_PX = 6.5;
const GAP = 4;
// the rows of words over and under the dots, and how far the middle run's line rises over the highest stack
const ROW = 14;
const RISE = 8;

/** Which bin of a strip `width` px wide each of `values` falls in, the bins being the strip cut into equal parts of `BIN` px
 *  or a little more. */
function binsOf(values: readonly Hours[], top: Hours, width: number): { bins: number[]; count: number } {
  const count = Math.max(1, Math.floor(width / BIN));
  const bins = values.map(v => Math.min(count - 1, Math.max(0, Math.floor((v / top) * count))));
  return { bins, count };
}

/** The most dots one bin of any of `strips` holds, at `width`, so that strips side by side are as tall as each other. */
export function tallest(strips: readonly (readonly Hours[])[], scale: Scale, width: number): number {
  let most = 1;
  for (const values of strips) {
    const held = new Map<number, number>();
    for (const b of binsOf(values, scale.top, width).bins) held.set(b, (held.get(b) ?? 0) + 1);
    most = Math.max(most, ...held.values());
  }
  return most;
}

type Label = { text: string; x: number; anchor: 'start' | 'middle' | 'end' };
/** Where everything of a strip goes, in px from its top left. */
export type StripLayout = {
  height: number;
  r: number;
  dots: { x: number; y: number }[];
  baseline: number;
  // how far down the dots begin
  over: number;
  // the middle run's line rises from its words to a little over the strip's own highest stack
  middle: { x: number; top: number; label: Label };
  target?: { x: number; label: Label };
  ticks: number[];
  ends: Label[];
};

const wide = (text: string) => text.length * CHAR_PX;
// a label centred on `x` as near as it can be without going past either side
const centred = (text: string, x: number, width: number): Label => {
  const half = wide(text) / 2;
  return { text, x: Math.min(Math.max(x, half), Math.max(half, width - half)), anchor: 'middle' };
};
const span = (l: Label): [number, number] => {
  const w = wide(l.text);
  return l.anchor === 'start' ? [l.x, l.x + w] : l.anchor === 'end' ? [l.x - w, l.x] : [l.x - w / 2, l.x + w / 2];
};
const MIDDLE = 'middle run';

/** The words under the middle run's line, which keep the line within them but move along it to leave room for the numbers
 *  at the ends of the scale; an end goes without its number when there is no such room, "0" first, since the other says the
 *  unit. */
function underMiddle(x: number, width: number, ends: readonly Label[]): { label: Label; ends: Label[] } {
  const w = wide(MIDDLE);
  for (const kept of [ends, ends.filter(e => e.text !== '0'), []]) {
    let [lo, hi] = [Math.max(0, x - w + GAP), Math.min(width - w, x - GAP)];
    for (const e of kept) {
      const [l, r] = span(e);
      if (r <= x) lo = Math.max(lo, r + GAP);
      else hi = Math.min(hi, l - GAP - w);
    }
    if (lo <= hi)
      return { label: { text: MIDDLE, x: Math.min(hi, Math.max(lo, x - w / 2)), anchor: 'start' }, ends: [...kept] };
  }
  return { label: { text: MIDDLE, x: Math.max(0, Math.min(x - w / 2, width - w)), anchor: 'start' }, ends: [] };
}

/** A strip of `dots` on `scale`, `width` px wide, its stacks as high as `stack` dots, with the target when the scale has it. Each
 *  dot sits at the middle of its bin, one over another from the axis up. The middle run's line runs down to its words under
 *  the axis, and the target's dashed line up to its words over the dots, so the two never meet. */
export function layoutOf(dots: Dots, scale: Scale, width: number, stack: number): StripLayout {
  const { top, unit, aim: target } = scale;
  const at = (h: Hours) => Math.min(width - 1, Math.max(1, (h / top) * width));
  const step = Math.min(2 * RADIUS + 1, MOST_HIGH / stack);
  const r = Math.min(RADIUS, (step - 1) / 2);
  const over = (target === undefined ? 0 : ROW) + 2;
  const baseline = over + RISE + stack * step + 1;
  const { bins, count } = binsOf(dots.values, top, width);
  const binWidth = width / count;
  const held = new Map<number, number>();
  const placed = bins.map(b => {
    const level = held.get(b) ?? 0;
    held.set(b, level + 1);
    return { x: (b + 0.5) * binWidth, y: baseline - 1.5 - r - level * step };
  });
  const ends: Label[] = [
    { text: '0', x: 0, anchor: 'start' },
    { text: quantity(Math.round((top / hoursIn(unit)) * 10) / 10, unit), x: width, anchor: 'end' },
  ];
  const under = underMiddle(at(dots.middle), width, ends);
  return {
    height: baseline + ROW + 4,
    r,
    dots: placed,
    baseline,
    over,
    middle: { x: at(dots.middle), top: baseline - Math.max(...held.values()) * step - RISE + 1, label: under.label },
    ...(target === undefined ? {} : { target: { x: at(target), label: centred('target', at(target), width) } }),
    ticks: scale.ticks.map(at),
    ends: under.ends,
  };
}
