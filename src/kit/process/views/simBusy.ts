import { peopleText } from '../engine/numberWords.ts';
import type { Over, Spread } from '../engine/overRuns.ts';
import { personName } from '../engine/words.ts';
import { type Done, namesOf } from './simDone.ts';
import { metOrder } from './simLines.ts';
import { percentRange, percentText, quantity, timeText } from './simTime.ts';

// How busy each role with people is in Simulate: the share of its people's working hours (their hours, on the days the role
// works) that one of them is busy with this process's work, over the weeks cases come in (engine/simulate.ts), as the range 8 in
// 10 runs fall in. A role is named in a line of its own when cases wait for it (waitsOn), which turns on how long they wait and
// not on one share for every size of role, since at the same share one person keeps cases waiting far longer than ten. Roles
// with `handles` or `meets` have no people to be busy and keep their own words. Pure, so Node can read it.

/** Where the mark on each bar is: a common rule of thumb for how busy a role can be, drawn only as a reference. */
export const BUSY = 0.85;

export type BusyRow = {
  person: string;
  name: string;
  count: number;
  people: string;
  busy: Spread;
  range: string;
  // cases wait for this role (waitsOn), which turns its bar amber and puts a line of its own under the rows
  named: boolean;
};
/** The heading, the line on what the share is, a line for each role cases wait for, and a row for each role with people. */
export type Busy = { title: string; line: string; named: string[]; rows: BusyRow[] };

type Row = Over['people'][number];

/** Whether cases wait for a role: its line keeps growing, or in the middle run they wait in its line longer, in its working
 *  hours, than the work each brings it, and that wait is a tenth or more of what a typical case takes, as the headline counts
 *  one. Working hours on both sides, since a night in line is one that more people would mostly not shorten. */
export function waitsOn(p: Row, typical: number | undefined): boolean {
  if (p.growing) return true;
  const [queued, brings, inLine] = [p.queued?.middle, p.brings?.middle, p.inLine?.middle];
  if (queued === undefined || brings === undefined || inLine === undefined || typical === undefined) return false;
  return queued > brings && inLine * 10 >= typical;
}

/** "Legal is busy 78% of the time, and contracts wait about 20 hours for them once they could begin, longer than the 4 hours
 *  of work each brings." or, for a line that keeps growing, "… and contracts wait longer and longer for them." */
export function busyLine(row: BusyRow, p: Row, many: string): string {
  const busy = percentText(row.busy.middle);
  if (p.growing) return `${row.name} is busy ${busy} of the time, and ${many} wait longer and longer for them.`;
  const [wait, work] = [timeText(p.inLine?.middle ?? 0), timeText(p.brings?.middle ?? 0)];
  return `${row.name} is busy ${busy} of the time, and ${many} wait about ${wait} for them once they could begin, longer than the ${work} of work each brings.`;
}

/** The rows for the roles with people in the order a case meets them, and none when no role has people. */
export function busyOf(done: Done): Busy | undefined {
  const { flow, over } = done;
  const met = metOrder(flow);
  const typical = over.finished.typical?.middle;
  const found = over.people
    .flatMap((p): { p: Row; row: BusyRow }[] => {
      const count = flow.people.find(x => x.id === p.person)?.people?.count;
      if (count === undefined || !p.busy) return [];
      const { busy } = p;
      const row = {
        person: p.person,
        name: personName(flow, p.person),
        count,
        people: peopleText(count),
        busy,
        range: percentRange(busy.low, busy.high),
        named: waitsOn(p, typical),
      };
      return [{ p, row }];
    })
    .toSorted((a, b) => met.indexOf(a.row.person) - met.indexOf(b.row.person));
  if (found.length === 0) return undefined;
  const { many } = namesOf(flow);
  const weeks = quantity(flow.volume?.weeks ?? 0, 'weeks');
  return {
    title: 'How busy people are',
    line: `The share of their working hours, on the days they work, that someone is busy with this process’s ${many}, over the ${weeks} ${many} come in, so a role near the mark may keep them waiting longer in a process that has run for months. The mark at ${percentText(BUSY)} is a common rule of thumb, but how long ${many} wait at a share depends on how many share the work, so a role is named only when its ${many} wait longer for it, in its working hours, than the work each brings.`,
    named: found.flatMap(({ p, row }) => (row.named ? [busyLine(row, p, many)] : [])),
    rows: found.map(x => x.row),
  };
}
