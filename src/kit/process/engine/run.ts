import { fill, filled, holds, named } from './cond.ts';
import { type Case, DAYS, type Flow, type Hours, type Message, type Reminder, type Step, type Value } from './flow.ts';

// Runs one case of a flow over time, as pure functions: each takes a State and returns a new one, never changing the one
// it was given, so a view can keep every state it has shown. How a case runs is written at the top of flow.ts.
//
// A step is active from the hour it is reached. If its days make it wait, it has not started (`started` is false until
// `starts`), and nothing about it happens, not its messages nor its reminders, until then. So the next thing to happen
// in a case is a start, a finish or a reminder, and at one hour a finish comes first, then a start, then a reminder.

export type Event =
  | { kind: 'start'; at: Hours; step: string }
  | { kind: 'finish'; at: Hours; step: string; choice?: string }
  | { kind: 'move'; at: Hours; move: string }
  | { kind: 'stopped'; at: Hours; step: string } // no move applied: that branch ends quietly
  | { kind: 'message'; at: Hours; message: string; to: string; subject: string; text: string } // slots filled
  | { kind: 'reminder'; at: Hours; reminder: string }
  | { kind: 'end'; at: Hours; end: string }
  | { kind: 'broke'; at: Hours; rule: string };

type Active = {
  step: string;
  reached: Hours;
  starts: Hours;
  due: Hours;
  visit: number;
  started: boolean;
  // how many of its step's reminders have been sent, in the order they fire
  reminded: number;
};

export type State = {
  flow: Flow;
  kase: Case;
  // the hour of the last thing that happened, or the hour asked for with advance; stays where the case ended
  at: Hours;
  values: Record<string, Value>;
  active: Active[];
  // step id → times reached
  visits: Record<string, number>;
  // ends reached, in order
  ended: string[];
  // person id → field ids they know
  known: Record<string, string[]>;
  events: Event[];
  done: boolean;
};

export type Outcome = { events: Event[]; path: string[]; end?: string; hours: Hours; broken: string[] };

type Due = { at: Hours; a: Active; kind: 'start' | 'finish' } | { at: Hours; a: Active; kind: 'reminder'; r: Reminder };
const RANK: Record<Due['kind'], number> = { finish: 0, start: 1, reminder: 2 };

// Hours are kept to the millionth, so lengths that don't add up exactly (0.1 + 24 + 25) still meet where they should.
const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

// reaches the first step at hour 0
export function start(flow: Flow, kase: Case): State {
  const w: State = {
    flow,
    kase,
    at: 0,
    values: { ...kase.values },
    active: [],
    visits: {},
    ended: [],
    known: Object.fromEntries(flow.people.map(p => [p.id, []])),
    events: [],
    done: false,
  };
  const first = flow.steps[0];
  if (first) reach(w, first);
  closeIfDone(w);
  return w;
}

// the hour of the next start, finish or reminder; undefined when the case is done
export const nextAt = (s: State): Hours | undefined => upcoming(s)?.at;

// runs everything due up to `until`, in time order
export function advance(s: State, until: Hours): State {
  const w = copy(s);
  drain(w, until);
  if (!w.done) w.at = Math.max(w.at, until);
  return w;
}

// that step finishes now, with `choice` in place of the case's own; nothing happens if the step is not running
export function act(s: State, step: string, choice?: string): State {
  const w = copy(s);
  const a = w.active.find(x => x.step === step && x.started);
  if (!a) return s;
  finish(w, a, choice);
  closeIfDone(w);
  return w;
}

export function runCase(flow: Flow, kase: Case): Outcome {
  const w = start(flow, kase);
  drain(w, Number.POSITIVE_INFINITY);
  const end = w.ended.at(-1);
  return {
    events: w.events,
    path: w.events.flatMap(e => (e.kind === 'start' ? [e.step] : [])),
    ...(end === undefined ? {} : { end }),
    hours: w.at,
    broken: w.events.flatMap(e => (e.kind === 'broke' ? [e.rule] : [])),
  };
}

// The rest changes a State it owns, one made by copy() or start(), so nothing the caller holds changes.

function copy(s: State): State {
  return {
    ...s,
    values: { ...s.values },
    active: s.active.map(a => ({ ...a })),
    visits: { ...s.visits },
    ended: [...s.ended],
    known: Object.fromEntries(Object.entries(s.known).map(([person, fields]) => [person, [...fields]])),
    events: [...s.events],
  };
}

function drain(w: State, until: Hours) {
  for (let d = upcoming(w); d && d.at <= until; d = upcoming(w)) occur(w, d);
}

function upcoming(s: State): Due | undefined {
  const due = s.active.flatMap((a): Due[] => {
    if (!a.started) return [{ at: a.starts, a, kind: 'start' }];
    const finish: Due = { at: a.due, a, kind: 'finish' };
    const next = nextReminder(s.flow, a);
    return next && next.at < a.due ? [finish, { at: next.at, a, kind: 'reminder', r: next.r }] : [finish];
  });
  return due.toSorted((x, y) => x.at - y.at || RANK[x.kind] - RANK[y.kind])[0];
}

// A step's reminders fire `after` hours after it starts and then every `every` hours, and where several fire at one hour
// the flow's order decides. `reminded` of them are gone, so the next is the one after.
function nextReminder(flow: Flow, a: Active): { at: Hours; r: Reminder } | undefined {
  const firings = flow.reminders
    .filter(r => r.at === a.step)
    .flatMap((r, order) =>
      Array.from({ length: r.every === undefined ? 1 : a.reminded + 1 }, (_, k) => ({
        at: tick(a.starts + r.after + k * (r.every ?? 0)),
        order,
        r,
      })),
    )
    .toSorted((x, y) => x.at - y.at || x.order - y.order);
  return firings[a.reminded];
}

function occur(w: State, d: Due) {
  w.at = d.at;
  switch (d.kind) {
    case 'start':
      // every step waiting for this hour starts together, however many there are
      for (const a of w.active.filter(x => !x.started && x.starts === d.at)) begin(w, a);
      break;
    case 'finish':
      finish(w, d.a);
      break;
    case 'reminder':
      remind(w, d.a, d.r);
      break;
    default: {
      const unhandled: never = d;
      return unhandled;
    }
  }
  closeIfDone(w);
}

const stepOf = (w: State, id: string): Step | undefined => w.flow.steps.find(s => s.id === id);

// the hour a step reached at `at` starts: at once, or at 09:00 of the next day it is allowed on
function startsAt(step: Step, at: Hours): Hours {
  const allowed = (day: number) => step.days.length === 0 || step.days.some(d => d === DAYS[day % 7]);
  const today = Math.floor((at + 9) / 24);
  if (allowed(today)) return at;
  for (let day = today + 1; day <= today + 7; day++) if (allowed(day)) return day * 24;
  return at;
}

function go(w: State, id: string) {
  const step = stepOf(w, id);
  if (step) reach(w, step);
  else reachEnd(w, id);
}

function reach(w: State, step: Step) {
  const visit = (w.visits[step.id] ?? 0) + 1;
  w.visits[step.id] = visit;
  const starts = startsAt(step, w.at);
  const takes = w.kase.takes[step.id] ?? step.takes;
  const a: Active = {
    step: step.id,
    reached: w.at,
    starts,
    due: tick(starts + takes),
    visit,
    started: false,
    reminded: 0,
  };
  w.active.push(a);
  if (starts === w.at) begin(w, a);
}

function begin(w: State, a: Active) {
  a.started = true;
  w.events.push({ kind: 'start', at: w.at, step: a.step });
  for (const m of w.flow.messages) if (m.on.kind === 'enter' && m.on.step === a.step) send(w, m);
  const by = stepOf(w, a.step)?.by ?? '';
  learn(w, by, filled(w.flow.people.find(p => p.id === by)?.sees ?? [], w));
}

function finish(w: State, a: Active, chosen?: string) {
  w.active = w.active.filter(x => x !== a);
  Object.assign(w.values, stepOf(w, a.step)?.sets);
  const picks = w.kase.choices[a.step];
  const choice = chosen ?? picks?.[Math.min(a.visit, picks.length) - 1];
  w.events.push({ kind: 'finish', at: w.at, step: a.step, ...(choice === undefined ? {} : { choice }) });
  const move = w.flow.moves.find(
    m => m.from === a.step && (m.choice === undefined || m.choice === choice) && (m.if === undefined || holds(m.if, w)),
  );
  if (!move) {
    w.events.push({ kind: 'stopped', at: w.at, step: a.step });
    return;
  }
  w.events.push({ kind: 'move', at: w.at, move: move.id });
  for (const to of move.to) go(w, to);
}

function reachEnd(w: State, end: string) {
  w.ended.push(end);
  w.events.push({ kind: 'end', at: w.at, end });
  for (const m of w.flow.messages) if (m.on.kind === 'end' && m.on.end === end) send(w, m);
}

function remind(w: State, a: Active, r: Reminder) {
  a.reminded++;
  w.events.push({ kind: 'reminder', at: w.at, reminder: r.id });
  const m = w.flow.messages.find(x => x.id === r.send);
  if (m) send(w, m, tick(w.at - a.starts));
}

function send(w: State, m: Message, waited?: Hours) {
  const subject = fill(m.subject, w, waited);
  w.events.push({ kind: 'message', at: w.at, message: m.id, to: m.to, subject, text: fill(m.text, w, waited) });
  learn(w, m.to, named(`${m.subject} ${m.text}`, w));
}

function learn(w: State, person: string, fields: string[]) {
  w.known[person] = [...new Set([...(w.known[person] ?? []), ...fields])];
}

// the case is done when nothing is active, and then its rules are checked
function closeIfDone(w: State) {
  if (w.done || w.active.length > 0) return;
  w.done = true;
  for (const r of w.flow.rules)
    if (r.when === 'end' && (r.if === undefined || holds(r.if, w)) && !holds(r.must, w))
      w.events.push({ kind: 'broke', at: w.at, rule: r.id });
}
