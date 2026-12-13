import type { Hours } from '../engine/flow.ts';
import { endName } from '../engine/words.ts';
import { type Done, namesOf } from './simDone.ts';
import { hoursIn, percentText, timeText, type Unit } from './simTime.ts';

// How long cases take, as bars of the share of cases that took each length of time, over every run together, in the unit the
// figures are told in. A bar is as wide as a round number of the unit (1, 2, 5, 10 and so on), and there are at most this
// many. The target is a line on the chart, and the cases within it are a different colour from the later ones, which can
// share a bar with them. Pure, so Node can read it.

const MOST_BARS = 24;
// the target is drawn on the chart when it is no further out than this many times the longest case
const REACH = 3;

/** A bar from `from` to `to` in the unit: the share of all the cases in it, those within the target and those later. */
type Bar = { from: number; to: number; within: number; later: number; words: string };
export type Bars = {
  unit: Unit;
  bars: Bar[];
  // the unit's number the axis runs to, and the labels along it
  end: number;
  ticks: { at: number; label: string }[];
  // the target's line: where it is in the unit, and what it is called; none with no target or when it is far off the chart
  aim?: { at: number; label: string };
  // the share of the tallest bar, which is as high as the chart
  peak: number;
  said: string;
};

// the least round width that makes no more than `most` bars of `top`
function widthFor(top: number, most: number): number {
  for (let power = -1; power < 8; power++)
    for (const m of [1, 2, 5]) {
      const w = Math.round(m * 10 ** power * 10) / 10;
      if (Math.ceil(top / w - 1e-9) <= most) return w;
    }
  return top;
}

const sharePhrase = (share: number): string => (share > 0 && share < 0.01 ? 'under 1%' : percentText(share));

/** The bars of the cases of every run that reach `end` (any end that finished when none), in `unit`; none when none did. */
export function barsOf(done: Done, end: string | null, unit: Unit): Bars | undefined {
  const { flow, results } = done;
  const times: Hours[] = [];
  for (const r of results)
    for (const c of r.cases)
      if (c.hours !== undefined && c.end !== undefined && (end === null || c.end === end)) times.push(c.hours);
  if (times.length === 0) return undefined;
  const per = hoursIn(unit);
  const longest = times.reduce((a, b) => Math.max(a, b), 0);
  const target = flow.target?.hours;
  const drawn = target !== undefined && target <= REACH * longest ? target : undefined;
  const top = Math.max(longest, drawn ?? 0) / per;
  const width = widthFor(top, MOST_BARS);
  const count = Math.max(1, Math.ceil(top / width - 1e-9));
  const within = new Array<number>(count).fill(0);
  const later = new Array<number>(count).fill(0);
  for (const h of times) {
    const at = Math.min(count - 1, Math.floor(h / per / width + 1e-9));
    if (target !== undefined && h <= target) within[at] = (within[at] ?? 0) + 1;
    else later[at] = (later[at] ?? 0) + 1;
  }
  const { many } = namesOf(flow);
  const bars = within.map((_, i): Bar => {
    const [from, to] = [Math.round(i * width * 10) / 10, Math.round((i + 1) * width * 10) / 10];
    const [a, b] = [(within[i] ?? 0) / times.length, (later[i] ?? 0) / times.length];
    return { from, to, within: a, later: b, words: `${from} to ${to} ${unit}: ${sharePhrase(a + b)} of ${many}` };
  });
  const end0 = Math.round(count * width * 10) / 10;
  const every = Math.max(1, Math.ceil(count / 6));
  const ticks = Array.from({ length: Math.floor(count / every) + 1 }, (_, i) => {
    const at = Math.round(i * every * width * 10) / 10;
    return { at, label: i === 0 ? `0 ${unit}` : `${at}` };
  });
  const inside = target === undefined ? 0 : times.filter(h => h <= target).length / times.length;
  const which = end === null ? '' : ` that end at ${endName(flow, end)}`;
  const said =
    target === undefined
      ? `Across all ${results.length} runs, ${times.length} ${many}${which}.`
      : `Across all ${results.length} runs, ${percentText(inside)} of ${many}${which} are done within the target of ${timeText(target)}, and ${percentText(1 - inside)} take longer.`;
  return {
    unit,
    bars,
    end: end0,
    ticks,
    ...(drawn === undefined ? {} : { aim: { at: drawn / per, label: `Target, ${timeText(drawn)}` } }),
    peak: bars.reduce((a, b) => Math.max(a, b.within + b.later), 0),
    said,
  };
}
