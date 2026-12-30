import { startsAt, stepEnd } from './clock.ts';
import { fill, filled, holds, told } from './cond.ts';
import { clockAt } from './entry.ts';
import type { Case, Flow, Hours, Message, Reminder, Rule, Step, Value } from './flow.ts';
import { isOptionalChoice } from './optionalMoves.ts';
import { heldFor } from './reach.ts';
import { type Left, startsInHours, timedWork, visitOf } from './work.ts';

// Runs one case of a flow over time, as pure functions: each takes a State and returns a new one, never changing the one
// it was given, so a view can keep every state it has shown. How a case runs is written at the top of flow.ts.
//
// A step is active from the hour it is reached. If its days make it wait, it has not started (`started` is false until
// `starts`), and nothing about it happens, not its messages nor its reminders, until then. A step with `join` is held
// instead until nothing else can reach it, and then waits for its days like any other. So the next thing to happen in a
// case is a start, a finish or a reminder, and at one hour a finish comes first, then a start, then a reminder. After each
// of them the held steps that can go are let go, then the rules `always` are checked, then the case closes if it is done.
// A step of a person with a limit, which a simulation of many cases sets, queues when it is reached or a join lets it go, and
// does nothing until the simulation lets it go at an hour (letGo). With no limit set a case runs as it always did.

// A step reached for the 51st time in one case stops the case: nothing in a real process goes round that often.
export const MAX_VISITS = 50;

export type Event =
  | { kind: 'start'; at: Hours; step: string; day?: Hours }
  | { kind: 'finish'; at: Hours; step: string; choice?: string }
  | { kind: 'move'; at: Hours; move: string }
  | { kind: 'stopped'; at: Hours; step: string } // no move applied: that branch ends quietly
  | { kind: 'message'; at: Hours; message: string; to: string; subject: string; text: string } // slots filled
  | { kind: 'reminder'; at: Hours; reminder: string }
  | { kind: 'end'; at: Hours; end: string }
  | { kind: 'broke'; at: Hours; rule: string } // the first time in a case
  | { kind: 'loop'; at: Hours; step: string }; // reached too often: the case stops there

type Active = {
  step: string;
  reached: Hours;
  starts: Hours;
  due: Hours;
  visit: number;
  // a join step reached and not yet let go; its `starts` and `due` are not known until it is
  held: boolean;
  // the hour a step of a limited person began to wait for it, and null for any other step
  queued: Hours | null;
  started: boolean;
  // the hours its person's day had yet to begin when it could have started, for one with no limit
  day?: Hours;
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
  // the people whose steps queue, and the luck each visit's time is drawn by (timeRange.ts), which a case alone has neither of
  limited?: ReadonlySet<string>;
  luck?: { run: number; n: number };
  // what is left of the visit a case in progress is partway through as a simulation begins
  left?: Left;
  // the step it began at, for a case in progress as a simulation begins
  from?: string;
};

export type Outcome = {
  events: Event[];
  path: string[];
  end?: string;
  hours: Hours;
  broken: string[];
  // the step that stopped the case by being reached too often
  loop?: string;
};

type Due = { at: Hours; a: Active; kind: 'start' | 'finish' } | { at: Hours; a: Active; kind: 'reminder'; r: Reminder };
const RANK: Record<Due['kind'], number> = { finish: 0, start: 1, reminder: 2 };

// Hours are kept to the millionth, so lengths that don't add up exactly (0.1 + 24 + 25) still meet where they should.
const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

// reaches the first step at hour `at` of the clock (0 when a case runs alone), or the step `from`, for a case already in
// progress as a simulation begins
export function start(
  flow: Flow,
  kase: Case,
  { at = 0, ...o }: Partial<Pick<State, 'at' | 'limited' | 'luck' | 'left' | 'from'>> = {},
) {
  const w: State = {
    flow,
    kase,
    at,
    values: { ...kase.values },
    active: [],
    visits: {},
    ended: [],
    known: Object.fromEntries(flow.people.map(p => [p.id, []])),
    events: [],
    done: false,
    ...o,
  };
  const first = flow.steps.find(s => s.id === o.from) ?? flow.steps[0];
  if (first) reach(w, first);
  settle(w);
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

/** What `act` is given to finish a step without taking an optional path: the case's own choice there, or none when that is
 *  an optional move's. It is no text, so it can't be a choice a flow offers. */
export const CARRY_ON = Symbol('carry on');

// that step finishes now, with `choice` in place of the case's own; nothing happens if the step is not running
export function act(s: State, step: string, choice?: string | typeof CARRY_ON): State {
  const w = copy(s);
  const a = w.active.find(x => x.step === step && x.started);
  if (!a) return s;
  finish(w, a, choice);
  settle(w);
  return w;
}

export function runCase(flow: Flow, kase: Case): Outcome {
  const w = start(flow, kase);
  drain(w, Number.POSITIVE_INFINITY);
  const end = w.ended.at(-1);
  const loop = w.events.find(e => e.kind === 'loop')?.step;
  return {
    events: w.events,
    path: w.events.flatMap(e => (e.kind === 'start' ? [e.step] : [])),
    ...(end === undefined ? {} : { end }),
    hours: w.at,
    broken: w.events.flatMap(e => (e.kind === 'broke' ? [e.rule] : [])),
    ...(loop === undefined ? {} : { loop }),
  };
}

type Told = Extract<Event, { kind: 'message' }>;

// For each person in the flow, what they know now, the last message sent to them, and the steps of theirs running
export function knowsAt(s: State): Record<string, { knows: string[]; told?: Told; doing: string[] }> {
  return Object.fromEntries(
    s.flow.people.map(p => {
      const told = s.events.findLast((e): e is Told => e.kind === 'message' && e.to === p.id);
      const doing = s.active.flatMap(a => (a.started && stepOf(s, a.step)?.by === p.id ? [a.step] : []));
      return [p.id, { knows: [...(s.known[p.id] ?? [])], ...(told ? { told } : {}), doing: [...new Set(doing)] }];
    }),
  );
}

/** A step of a limited person waiting to be let go: the visit of the step it is, and the hour it began to wait. */
export type Queued = { step: string; visit: number; since: Hours };

export const waitingFor = (s: State): Queued[] =>
  s.active.flatMap(a => (a.queued === null ? [] : [{ step: a.step, visit: a.visit, since: a.queued }]));

// These two change the State they are given, for a simulation that owns its cases' states and can't copy one per event.

/** Does the next thing due in a case, the one `nextAt` says the hour of. */
export function occurNext(w: State) {
  const d = upcoming(w);
  if (d) occur(w, d);
}

/** Lets the queued visit of a step begin at `at`, which is no earlier than the hour the case last did anything. */
export function letGo(w: State, step: string, visit: number, at: Hours) {
  const a = w.active.find(x => x.step === step && x.visit === visit && x.queued !== null);
  const s = a && stepOf(w, step);
  if (!a || !s) return;
  a.queued = null;
  w.at = at;
  launch(w, a, s);
  settle(w);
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
    if (a.held || a.queued !== null) return [];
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
      for (const a of w.active.filter(x => !x.started && !x.held && x.queued === null && x.starts === d.at))
        begin(w, a);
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
  settle(w);
}

const stepOf = (w: State, id: string): Step | undefined => w.flow.steps.find(s => s.id === id);

function go(w: State, id: string) {
  if (w.done) return; // the case stopped partway through a move to several steps
  const step = stepOf(w, id);
  if (step) reach(w, step);
  else reachEnd(w, id);
}

function reach(w: State, step: Step) {
  if (step.join && w.active.some(x => x.step === step.id && x.held)) return; // one held step, one visit
  const visit = (w.visits[step.id] ?? 0) + 1;
  w.visits[step.id] = visit;
  if (visit > MAX_VISITS) {
    w.events.push({ kind: 'loop', at: w.at, step: step.id });
    w.active = [];
    w.done = true;
    return;
  }
  const a: Active = {
    step: step.id,
    reached: w.at,
    starts: w.at,
    due: w.at,
    visit,
    held: step.join,
    queued: null,
    started: false,
    reminded: 0,
  };
  w.active.push(a);
  if (!a.held) schedule(w, a, step);
}

// a step that is not held queues when its person has a limit, and otherwise starts when its days and its person's hours allow
function schedule(w: State, a: Active, step: Step) {
  if (w.limited?.has(step.by)) a.queued = w.at;
  else launch(w, a, step);
}

// starts the step as its days allow, and finishes it once its time has gone by (the case's own, or the step's drawn for this
// visit) and its work is done in its person's working hours, or at any hour when it brings the case in (entry.ts)
function launch(w: State, a: Active, step: Step) {
  const clock = clockAt(w.flow, step, a.visit, w.from);
  const now = visitOf(w.flow, step, w.kase, a.visit, w.luck, w.left);
  // a visit the case is already partway through began before the run did, so there is no start of its person's day to wait
  // for, and a queue lets a visit go only in its person's hours, which it has waited for already
  const placed = w.left?.step === step.id && a.visit === 1;
  const own = !placed && !w.limited?.has(step.by) && startsInHours(now);
  a.starts = startsAt(step, clock, w.at, own);
  a.due = stepEnd(clock, a.starts, now.takes, timedWork(w.flow, now));
  if (a.starts > w.at) a.day = a.starts - w.at;
  if (a.starts === w.at) begin(w, a);
}

// A held step goes once no active step can reach it (heldFor); of steps held for each other, which no real flow has, the first
function release(w: State) {
  for (;;) {
    const stuck = w.active.length > 0 && w.active.every(a => a.held);
    const a = w.active.find(x => x.held && heldFor(w, x.step).length === 0) ?? (stuck ? w.active[0] : undefined);
    const step = a && stepOf(w, a.step);
    if (!a || !step) return;
    a.held = false;
    schedule(w, a, step);
  }
}

function begin(w: State, a: Active) {
  a.started = true;
  w.events.push({ kind: 'start', at: w.at, step: a.step, ...(a.day === undefined ? {} : { day: a.day }) });
  for (const m of w.flow.messages) if (m.on.kind === 'enter' && m.on.step === a.step) send(w, m);
  const by = stepOf(w, a.step)?.by ?? '';
  learn(w, by, filled(w.flow.people.find(p => p.id === by)?.sees ?? [], w));
}

function finish(w: State, a: Active, chosen?: string | typeof CARRY_ON) {
  w.active = w.active.filter(x => x !== a);
  Object.assign(w.values, stepOf(w, a.step)?.sets);
  const picks = w.kase.choices[a.step];
  const own = picks?.[Math.min(a.visit, picks.length) - 1];
  const choice = chosen === CARRY_ON ? (isOptionalChoice(w.flow, a.step, own) ? undefined : own) : (chosen ?? own);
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
  learn(w, m.to, told(m, w));
}

function learn(w: State, person: string, fields: string[]) {
  w.known[person] = [...new Set([...(w.known[person] ?? []), ...fields])];
}

// What follows every event, in this order: held steps that can go, the rules `always`, and the case closing, with its
// rules `end`, once nothing is active (a case stopped for looping has none to check).
function settle(w: State) {
  release(w);
  check(w, 'always');
  if (w.done || w.active.length > 0) return;
  w.done = true;
  check(w, 'end');
}

// a rule that is broken says so the first time only
function check(w: State, when: Rule['when']) {
  for (const r of w.flow.rules)
    if (
      r.when === when &&
      (r.if === undefined || holds(r.if, w)) &&
      !holds(r.must, w) &&
      !w.events.some(e => e.kind === 'broke' && e.rule === r.id)
    )
      w.events.push({ kind: 'broke', at: w.at, rule: r.id });
}
