import { personName } from '../engine/words.ts';
import type { Done } from './simDone.ts';
import { growing, type Line, longestWait, lookOf, metOrder, yAxis } from './simLines.ts';

// The waiting lines of the columns, drawn on one scale so that the lines of one column can be read against another's: the same
// people in every column, in the same colours, from the same run of each (the run that is the middle one of the process as it is
// now, the same ideas with the same luck in every column), and one height for the chart. Pure, so Node can read it.

const MOST_LINES = 3;

export type Plot = {
  // the lines of each column, in the order of the dones given, and none for a column with no people to draw
  columns: Line[][];
  top: number;
  ticks: number[];
  // the people drawn, for the legend that every column shares
  legend: Line[];
};

const noValues = (weeks: number): number[] => Array.from({ length: weeks + 1 }, () => 0);

/** The people whose lines are drawn: everyone whose line grows in some column, the three that end highest at most, in the order
 *  a case meets them; or the person the process as it is now makes wait longest when no line grows anywhere. */
function drawn(dones: Done[], run: number): string[] {
  const [now] = dones;
  if (!now) return [];
  const met = metOrder(now.flow);
  const at = (p: string) => (met.includes(p) ? met.indexOf(p) : met.length);
  const grows = [...new Set(dones.flatMap(d => growing(d.flow, d.over)))];
  if (grows.length === 0) {
    const longest = longestWait(now.flow, now.over);
    return longest === undefined ? [] : [longest];
  }
  const end = (p: string) =>
    Math.max(...dones.map(d => d.results[run]?.queues.find(q => q.person === p)?.waiting.at(-1) ?? 0));
  return grows
    .toSorted((a, b) => end(b) - end(a))
    .slice(0, MOST_LINES)
    .toSorted((a, b) => at(a) - at(b));
}

/** The lines of each of `dones`, the first being the process as it is now, and none for a column whose runs are not done. */
export function plotOf(dones: (Done | undefined)[]): Plot {
  const [now] = dones;
  if (!now) return { columns: [], top: 1, ticks: [0, 1], legend: [] };
  const run = now.over.middleRun ?? 0;
  const ready = dones.flatMap(d => (d ? [d] : []));
  const people = drawn(ready, run);
  const columns = dones.map(d =>
    d
      ? people.map((person, i): Line => {
          const waiting = d.results[run]?.queues.find(q => q.person === person)?.waiting;
          return {
            person,
            name: personName(d.flow, person),
            values: waiting ?? noValues(d.flow.volume?.weeks ?? 0),
            ...lookOf(i),
          };
        })
      : [],
  );
  const most = Math.max(0, ...columns.flat().flatMap(l => l.values));
  const { top, ticks } = yAxis(most);
  return { columns, top, ticks, legend: columns[0] ?? [] };
}

/** Where each line ends, in words, for a screen reader: "Legal 33, Governance board 17". */
export const endsOf = (lines: readonly Line[]): string =>
  lines.map(l => `${l.name} ${l.values.at(-1) ?? 0}`).join(', ');
