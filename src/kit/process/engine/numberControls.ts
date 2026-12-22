import { clockOf, workingIn } from './clock.ts';
import type { Flow, Handles, Meets, Move, Person, Step, Volume } from './flow.ts';
import { isFull, settle } from './shareMoves.ts';
import { saidFor } from './shares.ts';
import { hoursText, withSpan } from './spanControls.ts';
import { casesOf, DEFAULT_WEEKS, MOST_CASES, MOST_EVERY, MOST_PEOPLE, MOST_WEEKS, withLimit } from './volume.ts';
import { allWorkSaid } from './work.ts';

// The controls of the numbers a simulation is made from (flow.ts), which tweaks.ts hands each key that is not one of its
// own. A key written after `flow.` as
//   volume.perWeek, volume.weeks                        how many cases start in a week, and for how many weeks
//   steps.<id>.takes                                    the hours a step takes, 0 or more, and within its range when it has one
//   steps.<id>.work                                     the hours of it someone is busy for, 0 up to what it takes, or "all"
//                                                       when all of it is work, the hours its role works in it (`allWork`)
//   moves.<id>.share                                    how often the move's choice is made, 0 to 1
//   people.<id>.handles.cases, people.<id>.handles.per  what a role begins at most, and in a "day" or a "week"
//   people.<id>.meets.everyWeeks, ...meets.upTo         how often a role meets, and how many cases it takes
//   people.<id>.people.count                            how many people a role has, each on one case at a time
// (and the pairs of ends spanControls.ts sets)
// sets that one number, where the flow has none too; null takes it away (0 as well where 0 is no number it could be, since
// a control of the kind number can't hold null), and a number that would make the shares at a step pass 1 is refused with why.
// What a control sets is the person's own, so it is no guess: it has `source: 'control'`, and its cards stay the ones that
// said the number before. Where the flow had none, the rest of a pair that a control makes alone is the least that reads: one
// case, a week, one case at a meeting and a meeting every week. A control still at the value the original flow has changes
// nothing, so one the person did not move never undoes one they did, whichever is listed first. Pure.

type Made = Flow | string;
/** The value of the control `steps.<id>.work` that says all of the step is work. */
export const ALL = 'all';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const whole = (v: unknown, least: number, most = Number.POSITIVE_INFINITY): v is number =>
  isNumber(v) && Number.isInteger(v) && v >= least && v <= most;
// null takes a number away, and 0 where no number it could be is 0
const away = (v: unknown): boolean => v === null || v === 0;

function withoutVolume(flow: Flow): Flow {
  const { volume: _gone, ...rest } = flow;
  return rest;
}

const tooMany = (v: Pick<Volume, 'perWeek' | 'weeks' | 'busy'>): string | undefined => {
  const made = casesOf(v);
  return made > MOST_CASES
    ? `${v.weeks} weeks of ${v.perWeek} a week make ${made} cases on average, and at most ${MOST_CASES} are made: lower it`
    : undefined;
};

function volume(flow: Flow, was: Flow, field: string, v: unknown): Made {
  const have = flow.volume;
  if (field === 'perWeek') {
    if (away(v)) return withoutVolume(flow);
    if (!isNumber(v) || v <= 0)
      return 'needs a number above 0, how many cases start in a week, or null to take it away';
    if (was.volume?.perWeek === v) return flow;
    const next: Volume = { perWeek: v, weeks: DEFAULT_WEEKS, one: 'case', many: 'cases', cards: [], ...have };
    return tooMany({ ...next, perWeek: v }) ?? { ...flow, volume: { ...next, perWeek: v, source: 'control' } };
  }
  if (field === 'weeks') {
    if (!away(v) && !whole(v, 1, MOST_WEEKS))
      return `needs a whole number of weeks from 1 to ${MOST_WEEKS}, or null for ${DEFAULT_WEEKS}`;
    const weeks = away(v) ? DEFAULT_WEEKS : Number(v);
    if (was.volume?.weeks === weeks) return flow;
    if (have === undefined) return 'has no volume to give weeks to: set flow.volume.perWeek first';
    return tooMany({ ...have, weeks }) ?? { ...flow, volume: { ...have, weeks, source: 'control' } };
  }
  return `names nothing a control can change (volume.${field})`;
}

// the moves of `flow` that make the same choice at the same step as `move`, which carry one share between them
const group = (moves: readonly Move[], move: Move): Move[] =>
  moves.filter(m => m.from === move.from && m.choice === move.choice);

function share(flow: Flow, was: Flow, id: string, v: unknown): Made {
  const move = flow.moves.find(m => m.id === id);
  if (!move) return `names no move ${id}`;
  const mates = group(flow.moves, move);
  const step = flow.steps.find(s => s.id === move.from)?.name ?? move.from;
  const made = (moves: Move[]): Made => {
    const settled = settle(moves, was.moves, move.from, step);
    return typeof settled === 'string' ? settled : { ...flow, moves: settled };
  };
  if (v === null)
    return made(
      flow.moves.map(m => {
        if (!mates.includes(m) || m.share === undefined) return m;
        const { share: _gone, ...rest } = m;
        return rest;
      }),
    );
  if (!isNumber(v) || v < 0 || v > 1) return 'needs a number from 0 to 1 (0.35 for 35%), or null to take it away';
  if (move.choice === undefined) return 'has no choice to give a share to: only a move with a choice has one';
  const before = was.moves.find(m => m.id === id);
  if (before && saidFor(was.moves, before)?.of === v && !isFull(was.moves, move.from)) return flow;
  const carriers = mates.filter(m => m.share !== undefined);
  const onto = carriers.length > 0 ? carriers : [move];
  return made(
    flow.moves.map(m =>
      onto.includes(m) ? { ...m, share: { cards: [], ...m.share, of: v, source: 'control' as const } } : m,
    ),
  );
}

function takes(flow: Flow, was: Flow, id: string, v: unknown): Made {
  const step = flow.steps.find(s => s.id === id);
  if (!step) return `names no step ${id}`;
  if (!isNumber(v) || v < 0) return 'needs a number of hours';
  if (was.steps.find(s => s.id === id)?.takes === v) return flow;
  const r = step.takesRange;
  if (r && (v < r.from || v > r.to))
    return `${hoursText(v)} is outside the ${Math.round(r.from * 10) / 10} to ${hoursText(r.to)} that 8 in 10 visits take: change those first`;
  const said = { cards: step.takesSaid?.cards ?? [], source: 'control' as const };
  return { ...flow, steps: flow.steps.map(s => (s === step ? { ...s, takes: v, takesSaid: said } : s)) };
}

// the step without how much of it is work, whether that was hours of it or all of it, and without who said so
function withoutWork(step: Step): Step {
  const { work: _hours, allWork: _all, workSaid: _said, ...rest } = step;
  return rest;
}

// `all` is a person's answer that all of a step is work: one control with the hours, since a step has the one or the other,
// and which of them is said is never left to the order the controls are listed in
function work(flow: Flow, was: Flow, id: string, v: unknown): Made {
  const step = flow.steps.find(s => s.id === id);
  if (!step) return `names no step ${id}`;
  const before = was.steps.find(s => s.id === id);
  const put = (changed: Step): Flow => ({ ...flow, steps: flow.steps.map(s => (s === step ? changed : s)) });
  if (v === null) return put(withoutWork(step));
  const said = { cards: step.workSaid?.cards ?? [], source: 'control' as const };
  if (v === ALL) {
    if (before && allWorkSaid(before)) return flow;
    return put({ ...withoutWork(step), allWork: true, workSaid: said });
  }
  if (!isNumber(v) || v < 0) return 'needs a number of hours, "all" for all of it, or null to take it away';
  // work is done in its role's working hours, so a step holds no more of it than they work while it runs
  const most = workingIn(clockOf(flow, step.by), step.takes);
  if (v > most)
    return most < step.takes
      ? `is more than the ${most} hours its role works in the ${step.takes} hours the step takes`
      : `is more than the ${step.takes} hours the step takes: work is part of its time`;
  if (before?.work === v) return flow;
  return put({ ...withoutWork(step), work: v, workSaid: said });
}

const edit = (flow: Flow, id: string, change: (p: Person) => Person): Flow => ({
  ...flow,
  people: flow.people.map(p => (p.id === id ? change(p) : p)),
});

type LimitKey = 'handles' | 'meets' | 'people';
// the limit other than `own` that a person has, which a role can't have beside it
const otherLimit = (p: Person, own: LimitKey): LimitKey | undefined =>
  (['handles', 'meets', 'people'] as const).find(k => k !== own && p[k] !== undefined);
const ONE_LIMIT = (other: LimitKey, own: LimitKey) =>
  `has ${other}, and a role has ${own} or ${other}, not both: take ${other} away first`;

function handles(flow: Flow, was: Flow, id: string, field: string, v: unknown): Made {
  const p = flow.people.find(x => x.id === id);
  if (!p) return `names no person ${id}`;
  const before = was.people.find(x => x.id === id)?.handles;
  const ones: Handles = { cases: 1, per: 'week', cards: [], ...p.handles };
  if (field === 'cases' || field === 'per') {
    if (away(v)) {
      const { handles: _gone, ...rest } = p;
      return edit(flow, id, () => rest);
    }
    if (field === 'cases' && !whole(v, 1))
      return 'needs a whole number above 0, how many cases the role begins at most, or null to take it away';
    if (field === 'per' && v !== 'day' && v !== 'week') return 'needs "day" or "week", or null to take it away';
    if (before?.[field] === v) return flow;
    const other = otherLimit(p, 'handles');
    if (other) return ONE_LIMIT(other, 'handles');
    const next: Handles =
      field === 'cases' ? { ...ones, cases: Number(v) } : { ...ones, per: v === 'day' ? 'day' : 'week' };
    return edit(flow, id, x => withLimit(x, { handles: { ...next, source: 'control' } }));
  }
  return `names nothing a control can change (people.handles.${field})`;
}

function meets(flow: Flow, was: Flow, id: string, field: string, v: unknown): Made {
  const p = flow.people.find(x => x.id === id);
  if (!p) return `names no person ${id}`;
  const before = was.people.find(x => x.id === id)?.meets;
  const ones: Meets = { everyWeeks: 1, upTo: 1, cards: [], ...p.meets };
  if (field === 'everyWeeks' || field === 'upTo') {
    if (away(v)) {
      const { meets: _gone, ...rest } = p;
      return edit(flow, id, () => rest);
    }
    if (field === 'everyWeeks' && !whole(v, 1, MOST_EVERY))
      return `needs a whole number of weeks from 1 to ${MOST_EVERY}, how often they meet, or null to take it away`;
    if (field === 'upTo' && !whole(v, 1))
      return 'needs a whole number above 0, how many cases they take at a meeting, or null to take it away';
    if (before?.[field] === v) return flow;
    const other = otherLimit(p, 'meets');
    if (other) return ONE_LIMIT(other, 'meets');
    const next: Meets = field === 'everyWeeks' ? { ...ones, everyWeeks: Number(v) } : { ...ones, upTo: Number(v) };
    return edit(flow, id, x => withLimit(x, { meets: { ...next, source: 'control' } }));
  }
  return `names nothing a control can change (people.meets.${field})`;
}

function count(flow: Flow, was: Flow, id: string, field: string, v: unknown): Made {
  const p = flow.people.find(x => x.id === id);
  if (!p) return `names no person ${id}`;
  if (field !== 'count') return `names nothing a control can change (people.people.${field})`;
  if (away(v)) {
    const { people: _gone, ...rest } = p;
    return edit(flow, id, () => rest);
  }
  if (!whole(v, 1, MOST_PEOPLE))
    return `needs a whole number of people from 1 to ${MOST_PEOPLE}, how many the role has, or null to take it away`;
  if (was.people.find(x => x.id === id)?.people?.count === v) return flow;
  const other = otherLimit(p, 'people');
  if (other) return ONE_LIMIT(other, 'people');
  return edit(flow, id, x => withLimit(x, { people: { cards: [], ...p.people, count: v, source: 'control' } }));
}

/** `flow` with the control `path` (the key after `flow.`, split at its dots) set to `v`, or why it can't be, and nothing at
 *  all when `path` is no key of a number here, which is left to the caller. `was` is the flow before any control. */
export function withNumber(flow: Flow, was: Flow, path: readonly string[], v: unknown): Made | undefined {
  const [part, a = '', b = '', c = '', ...more] = path;
  if (more.length > 0) return undefined;
  if (part === 'volume' && path.length === 2) return volume(flow, was, a, v);
  if (part === 'steps' && path.length === 3 && b === 'takes') return takes(flow, was, a, v);
  if (part === 'steps' && path.length === 3 && b === 'work') return work(flow, was, a, v);
  if (part === 'moves' && path.length === 3 && b === 'share') return share(flow, was, a, v);
  if (part === 'people' && path.length === 4 && b === 'handles') return handles(flow, was, a, c, v);
  if (part === 'people' && path.length === 4 && b === 'meets') return meets(flow, was, a, c, v);
  if (part === 'people' && path.length === 4 && b === 'people') return count(flow, was, a, c, v);
  return withSpan(flow, was, path, v);
}
