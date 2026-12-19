import { officeOf } from './clock.ts';
import type { Flow, Hours, Person, Step, WorkingHours } from './flow.ts';
import { hourText } from './hours.ts';
import { DEFAULT_SIGMA, evenly, rangeAt } from './timeRange.ts';

// The controls of the numbers a simulation is made from that come as a pair of ends, which numberControls.ts hands on. A key
// written after `flow.` as
//   steps.<id>.takesRange.from, ...takesRange.to   the hours the quickest and the slowest of 8 in 10 visits to a step take
//   people.<id>.hours.from, ...hours.to            the hours of the day a person works, 0 to 24
//   office.from, office.to                         the same for everyone with no hours of their own: the office day
// sets that end. The other is the one the flow has, or where it has none, what the simulation uses then: the small spread a
// step with a single figure is given, the office day, or 09:00 to 17:00. null takes the pair away, back to that. A range
// holds the time the step usually takes, `takes` (flow.ts), and a day starts before it ends, and an end that would break
// either is refused with why; a pair set at once is set end by end, so tweaks.ts tries one again once the other is set. As
// numberControls.ts does, an end still at the value the original flow has changes nothing, and what is set has `source:
// 'control'`, keeping the cards that said it before. Pure.

type Made = Flow | string;
type Span = { from: Hours; to: Hours };
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const tenth = (h: Hours): number => Math.round(h * 10) / 10;

/** A number of hours in words, to a tenth of an hour. */
export const hoursText = (h: Hours): string => `${tenth(h)} ${tenth(h) === 1 ? 'hour' : 'hours'}`;

/** Why a step that takes `takes` can't have this range, or nothing when it can: 8 in 10 visits take from `from` to `to`, and
 *  the time it usually takes is one of them. */
function rangeRefusal(takes: Hours, r: Span): string | undefined {
  if (r.from <= 0) return 'the quickest of 8 in 10 visits needs to take more than 0 hours';
  if (r.to < r.from)
    return `the slowest of 8 in 10 visits, ${hoursText(r.to)}, would be quicker than the quickest, ${hoursText(r.from)}`;
  if (takes < r.from || takes > r.to)
    return `8 in 10 visits would take ${tenth(r.from)} to ${hoursText(r.to)}, which leaves out the ${hoursText(takes)} it usually takes: change that first`;
  return undefined;
}

const withStep = (flow: Flow, step: Step, change: Partial<Step>): Flow => ({
  ...flow,
  steps: flow.steps.map(s => (s === step ? { ...s, ...change } : s)),
});

function range(flow: Flow, was: Flow, id: string, end: string, v: unknown): Made {
  const step = flow.steps.find(s => s.id === id);
  if (!step) return `names no step ${id}`;
  if (end !== 'from' && end !== 'to') return `names nothing a control can change (steps.takesRange.${end})`;
  if (v === null) {
    const { takesRange: _gone, ...rest } = step;
    return { ...flow, steps: flow.steps.map(s => (s === step ? rest : s)) };
  }
  if (!isNumber(v) || v < 0) return 'needs a number of hours, or null to take it away';
  if (was.steps.find(s => s.id === id)?.takesRange?.[end] === v) return flow;
  const had = step.takesRange ?? { ...rangeAt(step.takes, evenly(DEFAULT_SIGMA)), cards: [] };
  const next = { ...had, [end]: v };
  const why = rangeRefusal(step.takes, next);
  return why ?? withStep(flow, step, { takesRange: { ...next, source: 'control' } });
}

// why a day can't run from `from` to `to`, or nothing when it can
const dayRefusal = (d: Span): string | undefined =>
  d.from < d.to
    ? undefined
    : `would start the day at ${hourText(d.from)}, not before it ends at ${hourText(d.to)}: a day starts before it ends`;

const isHour = (v: unknown): v is number => isNumber(v) && v >= 0 && v <= 24;
const NOT_AN_HOUR = 'needs an hour of the day from 0 to 24, or null to take it away';

function day(had: WorkingHours | undefined, fallback: Span, end: string, v: number): WorkingHours | string {
  const next = { cards: [], ...fallback, ...had, [end]: v };
  return dayRefusal(next) ?? { ...next, source: 'control' };
}

function office(flow: Flow, was: Flow, end: string, v: unknown): Made {
  if (end !== 'from' && end !== 'to') return `names nothing a control can change (office.${end})`;
  if (v === null) {
    const { office: _gone, ...rest } = flow;
    return rest;
  }
  if (!isHour(v)) return NOT_AN_HOUR;
  if (officeOf(was)[end] === v) return flow;
  const set = day(flow.office, officeOf(flow), end, v);
  return typeof set === 'string' ? set : { ...flow, office: set };
}

function person(flow: Flow, was: Flow, id: string, end: string, v: unknown): Made {
  const p = flow.people.find(x => x.id === id);
  if (!p) return `names no person ${id}`;
  if (end !== 'from' && end !== 'to') return `names nothing a control can change (people.hours.${end})`;
  const edit = (change: (x: Person) => Person): Flow => ({
    ...flow,
    people: flow.people.map(x => (x === p ? change(x) : x)),
  });
  if (v === null) {
    const { hours: _gone, ...rest } = p;
    return edit(() => rest);
  }
  if (!isHour(v)) return NOT_AN_HOUR;
  if (was.people.find(x => x.id === id)?.hours?.[end] === v) return flow;
  const fallback = p.system ? { from: 0, to: 24 } : officeOf(flow);
  const set = day(p.hours, fallback, end, v);
  return typeof set === 'string' ? set : edit(x => ({ ...x, hours: set }));
}

/** `flow` with the control `path` (the key after `flow.`, split at its dots) set to `v`, or why it can't be, and nothing at
 *  all when `path` is no key of a pair here. `was` is the flow before any control. */
export function withSpan(flow: Flow, was: Flow, path: readonly string[], v: unknown): Made | undefined {
  const [part, a = '', b = '', c = ''] = path;
  if (part === 'office' && path.length === 2) return office(flow, was, a, v);
  if (part === 'steps' && path.length === 4 && b === 'takesRange') return range(flow, was, a, c, v);
  if (part === 'people' && path.length === 4 && b === 'hours') return person(flow, was, a, c, v);
  return undefined;
}
