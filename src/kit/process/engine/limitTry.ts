import type { Flow, Person } from './flow.ts';
import { handlesWords, meetsWords, peopleText } from './numberWords.ts';
import { byTry, MOST_EVERY, withLimit } from './volume.ts';
import { personName } from './words.ts';

// The `limit` try (tries.ts): what a person can take on in a simulation, set to so many a day or a week, to a meeting every so
// many weeks that takes up to so many, or taken away. It replaces whichever limit they had, people too, since a person has one
// of them (flow.ts). A try is a proposal, so what it sets reads as the person's own: `source: 'control'` and none of the cards
// that said the number before, which say another. Pure, and never changes the flow it is given.

export type Limit =
  | { kind: 'handles'; cases: number; per: 'day' | 'week' }
  | { kind: 'meets'; everyWeeks: number; upTo: number }
  | { kind: 'none' };
export type LimitTry = { kind: 'limit'; person: string; limit: Limit };

const whole = (v: number, least: number, most = Number.POSITIVE_INFINITY): boolean =>
  Number.isInteger(v) && v >= least && v <= most;

/** The flow in which the person has the limit, or why it can't be: no such person, or a number a limit can't be. The flow
 *  itself when they have it already, so that a try that changes nothing says so. */
export function limitFlow(flow: Flow, t: LimitTry): Flow | string {
  const p = flow.people.find(x => x.id === t.person);
  if (!p) return `names no person ${t.person}`;
  const { limit } = t;
  const next = (change: Person): Flow => ({ ...flow, people: flow.people.map(x => (x === p ? change : x)) });
  switch (limit.kind) {
    case 'handles': {
      if (!whole(limit.cases, 1)) return 'needs a whole number of cases above 0';
      const h = p.handles;
      if (h?.cases === limit.cases && h.per === limit.per) return flow;
      return next(withLimit(p, { handles: { cases: limit.cases, per: limit.per, ...byTry() } }));
    }
    case 'meets': {
      if (!whole(limit.everyWeeks, 1, MOST_EVERY)) return `needs a whole number of weeks from 1 to ${MOST_EVERY}`;
      if (!whole(limit.upTo, 1)) return 'needs a whole number of cases above 0 for a meeting to take';
      const m = p.meets;
      if (m?.everyWeeks === limit.everyWeeks && m.upTo === limit.upTo) return flow;
      return next(withLimit(p, { meets: { everyWeeks: limit.everyWeeks, upTo: limit.upTo, ...byTry() } }));
    }
    case 'none':
      return p.handles || p.meets || p.people ? next(withLimit(p, {})) : flow;
    default: {
      const unhandled: never = limit;
      return unhandled;
    }
  }
}

const limitIn = (p: Person | undefined): Limit =>
  p?.handles
    ? { kind: 'handles', cases: p.handles.cases, per: p.handles.per }
    : p?.meets
      ? { kind: 'meets', everyWeeks: p.meets.everyWeeks, upTo: p.meets.upTo }
      : { kind: 'none' };

/** What the person is limited to, as it is written on their card and read back by a build: "handles 3 a week", "meets every
 *  4 weeks and takes up to 10", "has no limit". */
function limitWords(limit: Limit): string {
  switch (limit.kind) {
    case 'handles':
      return handlesWords({ ...limit, cards: [] });
    case 'meets':
      return meetsWords({ ...limit, cards: [] });
    case 'none':
      return 'has no limit';
    default: {
      const unhandled: never = limit;
      return unhandled;
    }
  }
}

/** The try in words, with what the person was limited to before: "Legal handles 6 a week", "Was 3 a week". */
export function limitText(t: LimitTry, flow: Flow): { what: string; was: string } {
  const person = flow.people.find(p => p.id === t.person);
  const had = limitIn(person);
  const was =
    had.kind === 'handles'
      ? `Was ${had.cases} a ${had.per}`
      : had.kind === 'meets'
        ? `Was every ${had.everyWeeks === 1 ? 'week' : `${had.everyWeeks} weeks`}, up to ${had.upTo}`
        : person?.people
          ? `Was ${peopleText(person.people.count)}`
          : 'Had no limit';
  return { what: `${personName(flow, t.person)} ${limitWords(t.limit)}`, was };
}

function sameLimit(a: Limit, b: Limit): boolean {
  if (a.kind === 'handles') return b.kind === 'handles' && a.cases === b.cases && a.per === b.per;
  if (a.kind === 'meets') return b.kind === 'meets' && a.everyWeeks === b.everyWeeks && a.upTo === b.upTo;
  return b.kind === 'none';
}

/** Whether the person that `after` has for them (found by the caller, by id or by the cards) is limited as the try says. */
export const limitMade = (t: LimitTry, after: Person[]): boolean =>
  after.some(p => sameLimit(limitIn(p), t.limit) && !(t.limit.kind === 'none' && p.people));

/** What the person is limited to in `flow`, for a form to start from. */
export const limitOf = (flow: Flow, person: string): Limit => limitIn(flow.people.find(p => p.id === person));
