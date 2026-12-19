import { peopleText } from '../engine/numberWords.ts';
import type { Spread } from '../engine/overRuns.ts';
import { personName } from '../engine/words.ts';
import { type Done, namesOf } from './simDone.ts';
import { metOrder } from './simLines.ts';
import { percentRange, percentText, quantity } from './simTime.ts';

// How busy each role with people is in Simulate: the share of its people's working hours (their hours, on the days the role
// works) that one of them is busy with this process's work, over the weeks cases come in (engine/simulate.ts), as the range 8 in 10 runs fall in. A role busier
// than BUSY in the middle run is named in a line of its own, since cases wait for it. Roles with `handles` or `meets` have
// no people to be busy and keep their own words. Pure, so Node can read it.

/** Busier than this, in the middle run, and cases wait for a role: past it a queue grows quickly as more come in. */
export const BUSY = 0.85;

export type BusyRow = {
  person: string;
  name: string;
  count: number;
  people: string;
  busy: Spread;
  range: string;
  over: boolean;
};
/** The heading, the line on what the share is, a line for each role busier than BUSY, and a row for each role with people. */
export type Busy = { title: string; line: string; named: string[]; rows: BusyRow[] };

/** "Legal is busy 92% of the time, so cases wait for them." */
export const busyLine = (name: string, busy: number, many: string): string =>
  `${name} is busy ${percentText(busy)} of the time, so ${many} wait for them.`;

/** The rows for the roles with people in the order a case meets them, and none when no role has people. */
export function busyOf(done: Done): Busy | undefined {
  const { flow, over } = done;
  const met = metOrder(flow);
  const rows = over.people
    .flatMap((p): BusyRow[] => {
      const count = flow.people.find(x => x.id === p.person)?.people?.count;
      if (count === undefined || !p.busy) return [];
      const { busy } = p;
      return [
        {
          person: p.person,
          name: personName(flow, p.person),
          count,
          people: peopleText(count),
          busy,
          range: percentRange(busy.low, busy.high),
          over: busy.middle > BUSY,
        },
      ];
    })
    .toSorted((a, b) => met.indexOf(a.person) - met.indexOf(b.person));
  if (rows.length === 0) return undefined;
  const { many } = namesOf(flow);
  const weeks = quantity(flow.volume?.weeks ?? 0, 'weeks');
  return {
    title: 'How busy people are',
    line: `The share of their working hours, on the days they work, that someone is busy with this process’s ${many}, over the ${weeks} ${many} come in. The mark is at ${percentText(BUSY)}: busier than that, ${many} wait longer and longer for them.`,
    named: rows.flatMap(r => (r.over ? [busyLine(r.name, r.busy.middle, many)] : [])),
    rows,
  };
}
