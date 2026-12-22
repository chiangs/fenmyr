import { warmWeeks } from '../engine/arrivals.ts';
import type { Flow } from '../engine/flow.ts';
import { peopleText } from '../engine/numberWords.ts';
import type { Over, Spread } from '../engine/overRuns.ts';
import { personName } from '../engine/words.ts';
import { holdsUp } from './headQueue.ts';
import { type Done, namesOf } from './simDone.ts';
import { metOrder } from './simLines.ts';
import { percentRange, percentText, quantity, timeText } from './simTime.ts';

// How busy each role with a limit is in Simulate, over the weeks cases come in, less the first few that the figures leave out
// while the queues fill (engine/simulate.ts), as the range 8 in 10 runs fall in: for a role with people the share of their
// working hours (their hours, on the days the role works) that one of them is busy with this process's work, for one that
// handles a number the share of that number its cases use, and for one that meets the share of the places at its meetings they
// take. A role is named in a line of its own when cases wait for it (waitsOn), which turns on how long they wait and not on one
// share for every size of role, since at the same share one person keeps cases waiting far longer than ten. Pure, so Node can
// read it.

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

/** Whether cases wait for a role: its line keeps growing, or a typical case waits for it a tenth or more of its time once it
 *  could begin (headQueue.ts `holdsUp`), the rule the headline names a role by, so the two never name different roles. */
export const waitsOn = (p: Row, typical: number | undefined): boolean => p.growing || holdsUp(p, typical);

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

/** "Legal is busy 68% of the time, and contracts wait about 14.3 hours for them once they could begin, a tenth or more of what a
 *  typical contract takes." For a line that keeps growing, "… and contracts wait longer and longer for them." For a role that
 *  meets, the wait is "before they start", as the headline says it of one case. */
export function busyLine(row: BusyRow, p: Row, names: { one: string; many: string }): string {
  const { one, many } = names;
  const lead = LEAD[row.kind](row.name, percentText(row.busy.middle));
  if (p.growing) return `${lead}, and ${many} wait longer and longer for them.`;
  const from = row.kind === 'meets' ? 'before they start' : 'once they could begin';
  return `${lead}, and ${many} wait about ${timeText(p.inLine?.middle ?? 0)} for them ${from}, a tenth or more of what a typical ${one} takes.`;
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

// the line under the rows, for the kinds of role a flow has: what a share is for each, the weeks they are over (`weeks`, as
// sharedWeeks says them), and when a role is named
function lineFor(kinds: ReadonlySet<Kind>, one: string, many: string, weeks: string): string {
  const what = KINDS.filter(k => kinds.has(k))
    .map(k => WHAT[k](many))
    .join(' ');
  return `${what} Each share is over ${weeks} ${many} come in, so a role near the mark may keep them waiting longer in a process that has run for months. The mark at ${percentText(BUSY)} is a common rule of thumb, but how long ${many} wait at a share depends on how many share the work, so a role is named when its line keeps growing or a typical ${one} waits for it a tenth or more of its time, as the headline counts a wait.`;
}

// the weeks a share is over, the same as the figures beside it: the runs start empty, so the first weeks, which the figures
// leave out (arrivals.ts `warmWeeks`), would read a full role as less than full. Every week when the runs start with cases in
// progress, which leave none out.
function sharedWeeks(flow: Flow): string {
  const weeks = flow.volume?.weeks ?? 0;
  const warm = flow.volume ? warmWeeks(flow.volume) : 0;
  return warm === 0 ? `the ${quantity(weeks, 'weeks')}` : `the last ${weeks - warm} of the ${quantity(weeks, 'weeks')}`;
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
  const names = namesOf(flow);
  const kinds = new Set(found.map(x => x.row.kind));
  return {
    title: 'How busy people are',
    line: lineFor(kinds, names.one, names.many, sharedWeeks(flow)),
    named: found.flatMap(({ p, row }) => (row.named ? [busyLine(row, p, names)] : [])),
    rows: found.map(x => x.row),
  };
}
