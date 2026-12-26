import type { Hours } from '../engine/flow.ts';
import { DOTS, type Over } from '../engine/overRuns.ts';
import { yAxis } from './simLines.ts';
import { hoursIn, quantity, rangeText, timeText, type Unit, unitFor } from './simTime.ts';

// Every case that finished, in every run together, drawn one by one as a strip of dots, so that no one figure is read as the
// answer (Hullman et al. 2015) and a person sees how long a single case can take, which the range of the typical time over
// the runs, the luck between them, doesn't say. It is a quantile dotplot (Kay et al. 2016): of all the cases in the order of
// their time, the 20 dots are the 2.5th percentile, the 7.5th and so on to the 97.5th, so that each dot stands for a twentieth
// of the cases and the quickest and slowest cases weigh no more than the others. The dots sit on a scale from 0, the same for
// every strip set side by side, stacked where they would touch, with a line where half of the cases are done and the target's,
// which their own words name. As a dot is a case, the dots left of the target's line are the share of the cases that meet it,
// to within a dot. A line says what a dot is, from the same counts as its words, so that it holds whether a dot is 1 in 20 of
// the cases or one case. Pure, so Node can read it.

type Times = Over['finished'];

/** A strip: the time of each dot, the time half of the cases are done within, the same in words for a screen reader, and the
 *  line that says what a dot is. */
export type Dots = { values: Hours[]; middle: Hours; words: string; caption: string };

/** The strip of the cases in `times`, told in `unit`, out of `runs`, the runs made, `one` and `many` naming a case, and against
 *  the `target` when there is one; none when no case finished. Each dot is 1 in `DOTS` of the cases, or one case when there are
 *  fewer. */
export function dotsOf(
  times: Times,
  unit: Unit,
  runs: number,
  names: { one: string; many: string },
  target?: Hours,
): Dots | undefined {
  const { cases } = times;
  if (!cases || cases.dots.length === 0) return undefined;
  const { dots: values, half } = cases;
  const n = values.length;
  // a card is 170 px at its narrowest, 144 px inside its edge and padding, and the line a person reads under the strip has to
  // stay in two lines there in DejaVu Sans, the widest font a machine is likely to fall back to
  const each = n < DOTS ? `one ${names.one}` : `1 in ${n} ${names.many}`;
  const count = n === 1 ? '1 dot,' : `${n} dots, each`;
  const span = rangeText(values[0] ?? 0, values.at(-1) ?? 0, unit);
  const spread = span.includes(' to ') ? `from ${span}, half of them within ${timeText(half, unit)}` : `all ${span}`;
  const aim = target === undefined ? '' : `, against a target of ${timeText(target)}`;
  return {
    values,
    middle: half,
    words: `${count} ${each} of the ${runs} runs: ${spread}${aim}.`,
    caption: `Each dot is ${each}.`,
  };
}

/** The one line that says what a dot is for strips set side by side, when each says it the same, which it does when every
 *  strip is of the same runs; none when they differ, and each is then told under its own strip. */
export function sharedCaption(strips: readonly Dots[]): string | undefined {
  const [first] = strips;
  return first !== undefined && strips.every(s => s.caption === first.caption) ? first.caption : undefined;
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
// the rows of words over and under the dots, and how far the line for half rises over the highest stack
const ROW = 14;
const RISE = 8;

type Bins = { of: number[]; at: (bin: number) => number };

/** Which bin of a strip `width` px wide each of `values` falls in, and where in px a bin's middle is. The bins are the strip cut
 *  into equal parts of `BIN` px or a little more, on each side of the target's line apart, so that no stack of dots stands
 *  over the line and a dot is on the side of it that its time is. Where a side that has dots is narrower than a bin, which
 *  has no room to keep them off the line, the strip is cut as if it had no target. */
function binsOf(values: readonly Hours[], { top, aim }: Scale, width: number): Bins {
  const px = (h: Hours) => (h / top) * width;
  const cramped =
    aim !== undefined &&
    ((px(aim) < BIN && values.some(v => v <= aim)) || (width - px(aim) < BIN && values.some(v => v > aim)));
  // the hours the line is cut at, and its place; the strip's end when there is no line to keep dots off
  const cut = aim === undefined || cramped ? top : aim;
  const edge = px(cut);
  const [before, after] = [Math.max(1, Math.floor(edge / BIN)), Math.max(1, Math.floor((width - edge) / BIN))];
  const of = values.map(v =>
    v <= cut
      ? Math.min(before - 1, Math.floor((v / cut) * before))
      : before + Math.min(after - 1, Math.floor(((v - cut) / (top - cut)) * after)),
  );
  const at = (bin: number) =>
    bin < before ? ((bin + 0.5) * edge) / before : edge + ((bin - before + 0.5) * (width - edge)) / after;
  return { of, at };
}

/** The most dots one bin of any of `strips` holds, at `width`, so that strips side by side are as tall as each other. */
export function tallest(strips: readonly (readonly Hours[])[], scale: Scale, width: number): number {
  let most = 1;
  for (const values of strips) {
    const held = new Map<number, number>();
    for (const b of binsOf(values, scale, width).of) held.set(b, (held.get(b) ?? 0) + 1);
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
  // the line for half rises from its words to a little over the strip's own highest stack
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
const MIDDLE = 'half';

/** The words under the line for half, which keep the line within them but move along it to leave room for the numbers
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
 *  dot sits at the middle of its bin, one over another from the axis up. The line for half runs down to its words under the
 *  axis, and the target's dashed line up to its words over the dots, so the two never meet. */
export function layoutOf(dots: Dots, scale: Scale, width: number, stack: number): StripLayout {
  const { top, unit, aim: target } = scale;
  const at = (h: Hours) => Math.min(width - 1, Math.max(1, (h / top) * width));
  const step = Math.min(2 * RADIUS + 1, MOST_HIGH / stack);
  const r = Math.min(RADIUS, (step - 1) / 2);
  const over = (target === undefined ? 0 : ROW) + 2;
  const baseline = over + RISE + stack * step + 1;
  const bins = binsOf(dots.values, scale, width);
  const held = new Map<number, number>();
  const placed = bins.of.map(b => {
    const level = held.get(b) ?? 0;
    held.set(b, level + 1);
    return { x: bins.at(b), y: baseline - 1.5 - r - level * step };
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
