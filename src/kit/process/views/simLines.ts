import { assumptions } from '../engine/assumptions.ts';
import type { Flow } from '../engine/flow.ts';
import type { Over } from '../engine/overRuns.ts';
import { personName } from '../engine/words.ts';
import type { Done } from './simDone.ts';

// The lines of Waiting, week by week: for each person whose line keeps growing, or else the person waited for longest, how
// many wait at the end of each week in the middle run of the runs. At most three lines, told apart by their ends' names and
// also by a dash pattern, so colour is never all there is. The numbers along the axes are whole numbers. Pure.

const MOST_LINES = 3;
// blue, orange and purple, checked together for readers who can't tell red from green or blue from yellow
const COLOURS = ['#2563eb', '#c2410c', '#7e22ce'];
const DASHES = ['', '8 4', '2 3'];

export type Line = { person: string; name: string; values: number[]; colour: string; dash: string };

/** The colour and dash pattern of the line drawn in place `i`. */
export const lookOf = (i: number): { colour: string; dash: string } => ({
  colour: COLOURS[i] ?? '#334155',
  dash: DASHES[i] ?? '',
});

/** The people with a limit in the order a case meets them: by where their first step comes in the flow's order of steps. */
export function metOrder(flow: Flow): string[] {
  return assumptions(flow).flatMap(a =>
    a.kind === 'handles' || a.kind === 'meets' || a.kind === 'people' || a.kind === 'nolimit' ? [a.id] : [],
  );
}

const inOrder = (flow: Flow, over: Over, people: readonly string[]): string[] => {
  const met = metOrder(flow);
  const at = (p: string) => (met.includes(p) ? met.indexOf(p) : met.length);
  return over.people
    .map(p => p.person)
    .filter(p => people.includes(p))
    .toSorted((a, b) => at(a) - at(b));
};

/** The people whose line keeps growing, in the order a case meets them. */
export const growing = (flow: Flow, over: Over): string[] =>
  inOrder(
    flow,
    over,
    over.people.filter(p => p.growing).map(p => p.person),
  );

/** The person a case waits for longest on average once they could have begun it, since that is what more of them would shorten,
 *  the first met on a tie; none when no case waited for anyone. */
export function longestWait(flow: Flow, over: Over): string | undefined {
  let best: { person: string; wait: number } | undefined;
  for (const person of inOrder(
    flow,
    over,
    over.people.map(p => p.person),
  )) {
    const wait = over.people.find(p => p.person === person)?.inLine?.middle;
    if (wait !== undefined && (best === undefined || wait > best.wait)) best = { person, wait };
  }
  return best?.person;
}

// the people drawn: those whose line grows, the three highest at the end when there are more, else the one waited for longest
function drawn(flow: Flow, over: Over): string[] {
  const grows = growing(flow, over);
  if (grows.length > 0) {
    const last = (p: string) => over.people.find(x => x.person === p)?.waitingAtLast.middle ?? 0;
    return inOrder(flow, over, grows.toSorted((a, b) => last(b) - last(a)).slice(0, MOST_LINES));
  }
  const longest = longestWait(flow, over);
  return longest === undefined ? [] : [longest];
}

/** The lines to draw, each person's from the middle run of `done`; none when nobody has a limit. */
export function linesOf({ flow, results, over }: Done): Line[] {
  const run = results[over.middleRun ?? 0];
  return drawn(flow, over).flatMap((person, i) => {
    const values = run?.queues.find(q => q.person === person)?.waiting;
    return values ? [{ person, name: personName(flow, person), values, ...lookOf(i) }] : [];
  });
}

const STEPS_OF_TEN = [1, 2, 5];
const STEPS = Array.from({ length: 30 }, (_, i) => (STEPS_OF_TEN[i % 3] ?? 1) * 10 ** Math.floor(i / 3));

/** The height of the chart and the whole numbers up its side: the least round step that gives at most five. */
export function yAxis(most: number): { top: number; ticks: number[] } {
  const step = STEPS.find(s => Math.ceil(most / s) <= 5) ?? 1;
  const top = Math.max(1, Math.ceil(most / step) * step);
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step) };
}

// about how wide a character of a label along the bottom is at 11 px, and the least room between two labels
const CHAR_PX = 6.5;
const LABEL_GAP = 6;

/** The weeks that carry a label along the bottom of a chart whose weeks span `width` px: week 0, every so many weeks with
 *  room for their labels, and the last week, which takes the place of the one before it when that is too close. Each label
 *  is the week's number centred on it, but the first and last say "Week" too, and the last ends at its week, so it takes the
 *  place of any before it that its label would reach. */
export function xTicks(weeks: number, width = Number.POSITIVE_INFINITY): number[] {
  const at = (n: number) => (weeks === 0 ? 0 : (n / weeks) * width);
  const wide = (n: number, named: boolean) => (named ? `Week ${n}` : String(n)).length * CHAR_PX;
  const every =
    [1, 2, 4, 5, 13, 26, 52].find(n => weeks / n <= 6 && at(n) >= (wide(0, true) + wide(n, false)) / 2 + LABEL_GAP) ??
    52;
  const ticks = Array.from({ length: Math.floor(weeks / every) + 1 }, (_, i) => i * every);
  const last = ticks.at(-1) ?? 0;
  const all = last === weeks || weeks - last < every / 2 ? [...ticks.slice(0, -1), weeks] : [...ticks, weeks];
  const clear = (n: number) => n === 0 || at(n) + wide(n, false) / 2 + LABEL_GAP <= at(weeks) - wide(weeks, true);
  return all.filter(n => n === weeks || clear(n));
}

/** What each line says of week `week`, as one line of words: "Week 12: Legal 15, Governance board 12". */
export const reading = (lines: readonly Line[], week: number): string =>
  `Week ${week}: ${lines.map(l => `${l.name} ${l.values[week] ?? 0}`).join(', ')}`;

/** Where labels at the ends of the lines go so they don't sit on each other: each as near its line's end as it can be, at least
 *  `gap` from the next, and between `low` and `high`. In the order given. */
export function apart(wanted: readonly number[], gap: number, low: number, high: number): number[] {
  const order = wanted.map((y, i) => ({ y, i })).toSorted((a, b) => a.y - b.y || a.i - b.i);
  const placed = order.map(o => Math.min(high, Math.max(low, o.y)));
  for (let k = 1; k < placed.length; k++) placed[k] = Math.max(placed[k] ?? 0, (placed[k - 1] ?? 0) + gap);
  for (let k = placed.length - 1; k >= 0; k--) {
    const above = placed[k + 1];
    placed[k] = Math.min(placed[k] ?? 0, above === undefined ? high : above - gap);
  }
  const out = new Array<number>(wanted.length).fill(0);
  for (const [k, o] of order.entries()) out[o.i] = placed[k] ?? o.y;
  return out;
}
