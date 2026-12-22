import type { Flow } from '../engine/flow.ts';
import { peopleText } from '../engine/numberWords.ts';
import type { Over, Spread } from '../engine/overRuns.ts';
import { personName } from '../engine/words.ts';
import { type Done, namesOf } from './simDone.ts';
import { metOrder } from './simLines.ts';
import { percentRange, percentText, quantity, timeText } from './simTime.ts';

// How busy each role with a limit is in Simulate, over the weeks cases come in (engine/simulate.ts), as the range 8 in 10 runs
// fall in: for a role with people the share of their working hours (their hours, on the days the role works) that one of them
// is busy with this process's work, for one that handles a number the share of that number its cases use, and for one that
// meets the share of the places at its meetings they take. A role is named in a line of its own when cases wait for it
// (waitsOn), which turns on how long they wait and not on one share for every size of role, since at the same share one person
// keeps cases waiting far longer than ten. Pure, so Node can read it.

/** Where the mark on each bar is: a common rule of thumb for how busy a role can be, drawn only as a reference. */
export const BUSY = 0.85;

const KINDS = ['people', 'handles', 'meets'] as const;
type Kind = (typeof KINDS)[number];

// what a role is limited to, as its row says it: "2 people", "3 a week", "up to 10 every 4 weeks". Only a role with people has a
// `count`, and only it can have a person more.
type Limited = { kind: 'people'; limit: string; count: number } | { kind: 'handles' | 'meets'; limit: string };

export type BusyRow = Limited & {
  person: string;
  name: string;
  busy: Spread;
  // how busy, in words: "Busy 15% to 19% of the time"
  said: string;
  // cases wait for this role (waitsOn), which turns its bar amber and puts a line of its own under the rows
  named: boolean;
};
/** The heading, the line on what the share is, a line for each role cases wait for, and a row for each role with a limit. */
export type Busy = { title: string; line: string; named: string[]; rows: BusyRow[] };

type Row = Over['people'][number];

/** Whether cases wait for a role: its line keeps growing, or in the middle run they wait in its line longer, in its working
 *  hours, than the work each brings it (for a role that handles a number, the working hours from one begin to the next), and
 *  that wait is a tenth or more of what a typical case takes, as the headline counts one. Working hours on both sides, since a
 *  night in line is one that more people would mostly not shorten. A role that meets is named only when its line grows: its
 *  cases wait for its next meeting however few come. */
export function waitsOn(p: Row, typical: number | undefined): boolean {
  if (p.growing) return true;
  const [queued, brings, inLine] = [p.queued?.middle, p.brings?.middle, p.inLine?.middle];
  if (queued === undefined || brings === undefined || inLine === undefined || typical === undefined) return false;
  return queued > brings && inLine * 10 >= typical;
}

const SAID: Record<Kind, (range: string) => string> = {
  people: range => `Busy ${range} of the time`,
  handles: range => `Takes on ${range} of what they can`,
  meets: range => `Fills ${range} of the places at their meetings`,
};
// the same as the start of a sentence about a role
const LEAD: Record<Kind, (name: string, share: string) => string> = {
  people: (name, share) => `${name} is busy ${share} of the time`,
  handles: (name, share) => `${name} takes on ${share} of what they can`,
  meets: (name, share) => `${name} fills ${share} of the places at their meetings`,
};

/** "Legal is busy 78% of the time, and contracts wait about 20 hours for them once they could begin, longer than the 4 hours
 *  of work each brings." For a line that keeps growing, "… and contracts wait longer and longer for them." A role that
 *  handles a number or meets has no work to set the wait against, so it says only "Legal takes on 95% of what they can, and
 *  contracts wait about 9 days for them once they could begin." */
export function busyLine(row: BusyRow, p: Row, many: string): string {
  const lead = LEAD[row.kind](row.name, percentText(row.busy.middle));
  if (p.growing) return `${lead}, and ${many} wait longer and longer for them.`;
  const wait = `${lead}, and ${many} wait about ${timeText(p.inLine?.middle ?? 0)} for them once they could begin`;
  return row.kind === 'people'
    ? `${wait}, longer than the ${timeText(p.brings?.middle ?? 0)} of work each brings.`
    : `${wait}.`;
}

function limitOf(person: Flow['people'][number] | undefined): Limited | undefined {
  if (person?.people) return { kind: 'people', limit: peopleText(person.people.count), count: person.people.count };
  if (person?.handles) return { kind: 'handles', limit: `${person.handles.cases} a ${person.handles.per}` };
  if (!person?.meets) return undefined;
  const { upTo, everyWeeks } = person.meets;
  return { kind: 'meets', limit: `up to ${upTo} every ${everyWeeks === 1 ? 'week' : `${everyWeeks} weeks`}` };
}

// what a share is, for each kind of role a flow has
const WHAT: Record<Kind, (many: string) => string> = {
  people: many =>
    `For people, the share of their working hours, on the days they work, that someone is busy with ${many}.`,
  handles: many =>
    `For a number they can take on, the share of it that ${many} use, as if each kept them busy until the next could start.`,
  meets: many => `For meetings, the share of their places that ${many} take.`,
};

// the line under the rows, for the kinds of role a flow has: what a share is for each, that they are over the weeks cases come
// in, and when a role is named
function lineFor(kinds: ReadonlySet<Kind>, many: string, weeks: string): string {
  const what = KINDS.filter(k => kinds.has(k))
    .map(k => WHAT[k](many))
    .join(' ');
  const byWait = `how long ${many} wait at a share depends on how many share the work, so a role is named only when its ${many} wait longer for it, in its working hours, than the work each brings`;
  const byGrowth = `a role that meets is named only when its line keeps growing, since its ${many} wait for the next meeting however few come`;
  const waits = kinds.has('people') || kinds.has('handles');
  const named = [waits ? byWait : '', kinds.has('meets') ? byGrowth : ''].filter(n => n !== '');
  return `${what} Each share is over the ${weeks} ${many} come in, so a role near the mark may keep them waiting longer in a process that has run for months. The mark at ${percentText(BUSY)} is a common rule of thumb, but ${named.join(', and ')}.`;
}

/** The rows for the roles with a limit in the order a case meets them, and none when no role has one. */
export function busyOf(done: Done): Busy | undefined {
  const { flow, over } = done;
  const met = metOrder(flow);
  const typical = over.finished.typical?.middle;
  const found = over.people
    .flatMap((p): { p: Row; row: BusyRow }[] => {
      const limit = limitOf(flow.people.find(x => x.id === p.person));
      if (!limit || !p.busy) return [];
      const { busy } = p;
      const row: BusyRow = {
        ...limit,
        person: p.person,
        name: personName(flow, p.person),
        busy,
        said: SAID[limit.kind](percentRange(busy.low, busy.high)),
        named: waitsOn(p, typical),
      };
      return [{ p, row }];
    })
    .toSorted((a, b) => met.indexOf(a.row.person) - met.indexOf(b.row.person));
  if (found.length === 0) return undefined;
  const { many } = namesOf(flow);
  const kinds = new Set(found.map(x => x.row.kind));
  return {
    title: 'How busy people are',
    line: lineFor(kinds, many, quantity(flow.volume?.weeks ?? 0, 'weeks')),
    named: found.flatMap(({ p, row }) => (row.named ? [busyLine(row, p, many)] : [])),
    rows: found.map(x => x.row),
  };
}
