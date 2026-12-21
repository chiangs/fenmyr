import type { Flow } from './flow.ts';
import { withHowLong } from './howLong.ts';
import { withNumber } from './numberControls.ts';
import { fitValue, parseFlow } from './parse.ts';
import { tidy } from './shareMoves.ts';

// The flow as the prototype's controls set it. The controls are the entries of src/tweaks.json, which Fenmyr draws above
// the preview and the person moves without a build. A control named `flow.<part>.<id>.<field>` sets one number or name
// of the flow that flow.json describes:
//   flow.steps.<id>.by                                 the person who does a step
//   flow.reminders.<id>.after, ...every                the hours before a reminder, and between its repeats
//   flow.moves.<id>.value                              what the move's condition on one field compares with
//   flow.people.<id>.authority                         what a person may do, as a list or as text split at commas
//   flow.target.hours, flow.actual.from, flow.actual.to  how long the whole process should take and, people say, takes
//                                                        today (howLong.ts): these have no id, and null or 0 takes one away
//   flow.volume.perWeek, flow.volume.weeks               how many cases start in a week, for how many weeks (numberControls.ts)
//   flow.steps.<id>.takes                                the hours a step takes
//   flow.steps.<id>.work                                 the hours of it someone is busy for, or "all" for all of it
//   flow.moves.<id>.share                                how often the move's choice is made, 0 to 1
//   flow.people.<id>.handles.cases, ...handles.per       what a role begins at most, in a "day" or a "week"
//   flow.people.<id>.meets.everyWeeks, ...meets.upTo     how often a role meets and how many cases it takes then
//   flow.people.<id>.people.count                        how many people a role has
//   flow.steps.<id>.takesRange.from, ...takesRange.to    the hours 8 in 10 visits to a step take (spanControls.ts)
//   flow.people.<id>.hours.from, ...hours.to             the hours of the day a person works
//   flow.office.from, flow.office.to                     the same for all with no hours of their own, the office day
// (a number a control sets has `source: 'control'`, so it reads as the person's and no guess), and `cases` holds the
// person's own cases, in the shape flow.json has them, which take the place of the flow's. A control that names no such
// part, or whose value doesn't fit what it sets, changes nothing and is listed in `ignored` with why; any other control is
// some other part of the prototype's and is left alone. Pure, and never changes the flow it is given.

type Change = Flow | string;
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

const hours = (v: unknown, above: boolean): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && (above ? v > 0 : v >= 0) ? v : undefined;

// text, or a list of text, as the list of its non-empty parts
function listOf(v: unknown): string[] | undefined {
  const parts =
    typeof v === 'string' ? v.split(',') : Array.isArray(v) ? v.filter(x => typeof x === 'string') : undefined;
  if (Array.isArray(v) && parts?.length !== v.length) return undefined;
  return parts?.map(t => t.trim()).filter(t => t !== '');
}

// `list` with the item `id` as `change` makes it, or why that can't be done
function edit<T extends { id: string }>(list: T[], id: string, noun: string, change: (item: T) => T | string) {
  const item = list.find(x => x.id === id);
  if (!item) return `names no ${noun} ${id}`;
  const got = change(item);
  return typeof got === 'string' ? got : list.map(x => (x === item ? got : x));
}

const apply = <T extends 'steps' | 'moves' | 'reminders' | 'people'>(
  flow: Flow,
  part: T,
  made: Flow[T] | string,
): Change => (typeof made === 'string' ? made : { ...flow, [part]: made });

function change(flow: Flow, part: string, id: string, field: string, v: unknown): Change {
  switch (`${part}.${field}`) {
    case 'steps.by': {
      if (typeof v !== 'string' || !flow.people.some(p => p.id === v)) return 'needs the id of a person in this flow';
      return apply(
        flow,
        'steps',
        edit(flow.steps, id, 'step', s => ({ ...s, by: v })),
      );
    }
    case 'reminders.after':
    case 'reminders.every': {
      const gap = hours(v, true);
      if (gap === undefined) return 'needs a number of hours above 0';
      const key = field === 'after' ? 'after' : 'every';
      return apply(
        flow,
        'reminders',
        edit(flow.reminders, id, 'reminder', r => ({ ...r, [key]: gap })),
      );
    }
    case 'moves.value':
      return apply(
        flow,
        'moves',
        edit(flow.moves, id, 'move', m => {
          const c = m.if;
          if (c?.kind !== 'field' || c.op === 'set') return 'has no condition on one field to give a value to';
          const got = fitValue(
            flow.fields.find(f => f.id === c.field),
            v,
          );
          return got === undefined ? `needs a value ${c.field} can be` : { ...m, if: { ...c, value: got } };
        }),
      );
    case 'people.authority': {
      const authority = listOf(v);
      if (!authority) return 'needs text, or a list of text';
      return apply(
        flow,
        'people',
        edit(flow.people, id, 'person', p => ({ ...p, authority })),
      );
    }
    default:
      return `names nothing a control can change (${part}.${field})`;
  }
}

// What parseFlow reads of a case needs only the people, fields, steps, ends and the choices the moves offer, so a case is
// checked by the very code that checks flow.json's own: against a flow made of just those, written as flow.json writes them.
const shellOf = (flow: Flow) => ({
  v: 1,
  name: flow.name,
  people: flow.people.map(p => ({ id: p.id, name: p.name })),
  fields: flow.fields.map(f => ({ id: f.id, label: f.label, type: f.type, options: f.options })),
  steps: flow.steps.map(s => ({ id: s.id, name: s.name, by: s.by, takes: s.takes })),
  ends: flow.ends.map(e => ({ id: e.id, name: e.name })),
  moves: flow.moves.map(m => ({
    id: m.id,
    from: m.from,
    to: m.to,
    ...(m.choice === undefined ? {} : { choice: m.choice }),
  })),
});

// the cases `raw` lists that the flow can run, and what is wrong with each that it can't
function readCases(flow: Flow, raw: unknown): { cases: Flow['cases']; ignored: string[] } {
  if (!Array.isArray(raw)) return { cases: flow.cases, ignored: ['cases: must be a list of cases'] };
  const shell = shellOf(flow);
  const seen = new Set<string>();
  const ignored: string[] = [];
  const cases = raw.flatMap((c: unknown, i) => {
    const id = isRecord(c) && typeof c.id === 'string' ? c.id : undefined;
    if (id !== undefined && seen.has(id)) {
      ignored.push(`cases.${id}: has the same id as another`);
      return [];
    }
    const read = parseFlow({ ...shell, cases: [c] });
    // the shell has the flow's own steps, so it is never blank
    if (read.kind !== 'ok') {
      if (read.kind === 'bad') ignored.push(...read.errors.map(e => e.replace(/^cases\[0\]/, `cases[${i}]`)));
      return [];
    }
    const [kase] = read.flow.cases;
    if (kase) seen.add(kase.id);
    return kase ? [kase] : [];
  });
  return { cases, ignored };
}

// `flow` with one control set, or why it can't be; `was` is the flow before any control
function changed(flow: Flow, was: Flow, key: string, v: unknown): Change {
  const path = key.split('.').slice(1);
  const [part, id, field, ...more] = path;
  return (
    withNumber(flow, was, path, v) ??
    (part && id && field && more.length === 0
      ? change(flow, part, id, field, v)
      : (part === 'target' || part === 'actual') && id && field === undefined
        ? withHowLong(flow, was, `${part}.${id}`, v)
        : 'is not flow.<part>.<id>.<field>, flow.target.hours, flow.actual.from or flow.actual.to')
  );
}

export function withTweaks(flow: Flow, tweaks: Record<string, unknown>): { flow: Flow; ignored: string[] } {
  let out = flow;
  // a control with no value, which Reset leaves one the preview made, sets nothing
  let left = Object.entries(tweaks).filter(([key, v]) => key.startsWith('flow.') && v !== undefined);
  let ignored: string[] = [];
  // One control can make room for another, such as a share lowered for one raised, or a limit taken away for a meeting. So
  // those that didn't fit are tried again once others have, and the order they are listed in decides nothing.
  for (let before = left.length + 1; left.length > 0 && left.length < before; ) {
    before = left.length;
    ignored = [];
    left = left.filter(([key, v]) => {
      const made = changed(out, flow, key, v);
      if (typeof made !== 'string') out = made;
      else ignored.push(`${key}: ${made}`);
      return typeof made === 'string';
    });
  }
  const moves = tidy(out.moves, flow.moves);
  if (moves !== out.moves) out = { ...out, moves };
  // nothing there, or null, is no cases of the person's own
  if (tweaks.cases !== undefined && tweaks.cases !== null) {
    const read = readCases(out, tweaks.cases);
    out = { ...out, cases: read.cases };
    ignored.push(...read.ignored);
  }
  return { flow: out, ignored };
}

/** The value of each control in src/tweaks.json, by its key, as the kit hands them to withTweaks: what is saved, and none
 *  of what the person has moved in the preview since. Nothing but a set of controls gives none. */
export function controlValues(tweaks: unknown): Record<string, unknown> {
  if (!isRecord(tweaks)) return {};
  return Object.fromEntries(
    Object.entries(tweaks).map(([key, control]) => [key, isRecord(control) ? control.value : undefined]),
  );
}
