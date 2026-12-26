import { hoursText } from './cond.ts';
import { diffFlows } from './diff.ts';
import type { Cond, Flow } from './flow.ts';
import { type LimitTry, limitFlow, limitText } from './limitTry.ts';
import { type RouteTry, routeFlow, routeText } from './routeTry.ts';
import { type ShareTry, shareFlow, shareText } from './shareTry.ts';
import { soonerFlow } from './sooner.ts';
import { withTweaks } from './tweaks.ts';
import { condText, fieldLabel, personName, stepName, targetName } from './words.ts';
import { type WaitTry, type WorkTry, workFlow, workText } from './workTry.ts';

// A change the person tries on a process to see what it does to the same cases, as data. applyTries gives the flow the
// changes make, one after another, each on the flow the ones before it made, so the same cases can be run on both and
// compared (score.ts); tryText says each in plain words for the list of changes. Pure, and never changes the flow it is
// given. A try that names nothing, can't be done or would change nothing is left out and listed with why.
//
// - number    one number of a part: what a move's condition compares with (`value`), the hours before a reminder
//             (`after`) or between its repeats (`every`), or the hours a step `takes`, set as flow.<part>.<id>.<field> is
//             by a control (tweaks.ts), with the same rules
// - work      a step's work done in so many hours, its waiting after it as it was, so its time changes to keep that wait
// - wait      how long a step's visits wait after their work, on average, so many hours, its work as it was (workTry.ts)
// - skip      the step is not done. Every move into it goes where the step's first move that the choice `as` allows goes,
//             that move's own condition dropped. The step stays in the flow, with nothing reaching it
// - sooner    the step starts as soon as `after` is done, alongside what already follows it. Every move into the step goes
//             where the step's one way out goes, each move out of `after` that can lead to the step (and is not a way back)
//             also goes to it, and every step it leads to waits for it (`join`). It can't be the first step, `after`
//             itself, a step that does not come after `after`, or one that decides where the case goes next (more than one
//             move out, or one with a choice or a condition)
// - give      someone else does the step
// - off       a path no case takes: the move is gone. A case that chose it goes on with its next choice there, as the
//             engine does with no choice made: when no other move from the step has the choice, it is taken out of every
//             case's `choices`, and a case left with none stops short unless a move with no choice applies
// - tell      the message also goes to someone else, as a copy with its own id, `<message>-to-<person>`. A message a
//             reminder sends is copied with that reminder, which the engine needs to send it
// - grant     the person may do something more
// - limit     what a person can take on: so many a day or a week, a meeting every so many weeks that takes up to so many, so
//             many people, or none, whichever limit they had (limitTry.ts)
// - share     how often a choice is made at its step, the other choices making room (shareTry.ts)
// - route     some of the cases that take one way out of a step go straight to a later step or an end, with a choice of their
//             own, taken from the ones that took the old choice and no others (routeTry.ts)
// None of the last three changes a case run alone, which keeps its choices and has no queue: they are for a simulation of many.
export type Try =
  | {
      kind: 'number';
      part: 'moves' | 'reminders' | 'steps';
      id: string;
      field: 'value' | 'after' | 'every' | 'takes';
      value: number;
    }
  | { kind: 'skip'; step: string; as?: string }
  | { kind: 'sooner'; step: string; after: string }
  | { kind: 'give'; step: string; person: string }
  | { kind: 'off'; move: string }
  | { kind: 'tell'; message: string; person: string }
  | { kind: 'grant'; person: string; authority: string }
  | WorkTry
  | WaitTry
  | LimitTry
  | ShareTry
  | RouteTry;

type Of<K extends Try['kind']> = Extract<Try, { kind: K }>;
type FieldCond = Extract<Cond, { kind: 'field' }>;

// the flow a try makes, or why it can't be done
type Made = Flow | string;

export function applyTries(flow: Flow, tries: Try[]): { flow: Flow; ignored: { try: Try; why: string }[] } {
  const ignored: { try: Try; why: string }[] = [];
  let out = flow;
  for (const t of tries) {
    const made = make(out, t);
    if (typeof made !== 'string' && diffFlows(out, made).length > 0) out = made;
    else ignored.push({ try: t, why: typeof made === 'string' ? made : 'changes nothing' });
  }
  return { flow: out, ignored };
}

function make(flow: Flow, t: Try): Made {
  switch (t.kind) {
    case 'number':
      return tweak(flow, t.part, t.id, t.field, t.value);
    case 'skip':
      return skip(flow, t);
    case 'sooner':
      return soonerFlow(flow, t.step, t.after);
    case 'give':
      return tweak(flow, 'steps', t.step, 'by', t.person);
    case 'off':
      return off(flow, t.move);
    case 'tell':
      return tell(flow, t);
    case 'grant': {
      const person = flow.people.find(p => p.id === t.person);
      const authority = t.authority.trim();
      if (!person) return `names no person ${t.person}`;
      if (person.authority.includes(authority)) return flow;
      return tweak(flow, 'people', t.person, 'authority', [...person.authority, authority]);
    }
    case 'work':
    case 'wait':
      return workFlow(flow, t);
    case 'limit':
      return limitFlow(flow, t);
    case 'share':
      return shareFlow(flow, t);
    case 'route':
      return routeFlow(flow, t);
    default: {
      const unhandled: never = t;
      return unhandled;
    }
  }
}

// one control of tweaks.ts, set to `value`
function tweak(flow: Flow, part: string, id: string, field: string, value: unknown): Made {
  const key = `flow.${part}.${id}.${field}`;
  const got = withTweaks(flow, { [key]: value });
  const [why] = got.ignored;
  return why === undefined ? got.flow : why.slice(key.length + 2);
}

// The path is gone. A case that chose it goes on with its next choice at the step, as long as no other path from the step
// is for that choice, and a case left with none has no choice there at all.
function off(flow: Flow, id: string): Made {
  const gone = flow.moves.find(m => m.id === id);
  if (!gone) return `names no move ${id}`;
  const moves = flow.moves.filter(m => m !== gone);
  const { from, choice } = gone;
  if (choice === undefined || moves.some(m => m.from === from && m.choice === choice)) return { ...flow, moves };
  const cases = flow.cases.map(k => {
    const { [from]: chosen, ...rest } = k.choices;
    const left = chosen?.filter(c => c !== choice) ?? [];
    return chosen === undefined || left.length === chosen.length
      ? k
      : { ...k, choices: left.length > 0 ? { ...rest, [from]: left } : rest };
  });
  return { ...flow, moves, cases };
}

// A case goes on as it would if the step were done and `as` chosen: along the step's first move that allows the choice, as
// the engine finds it (a move with no choice allows any, and with no `as` only such moves are allowed), but not its
// condition, which no case is there to meet.
function skip(flow: Flow, { step, as }: Of<'skip'>): Made {
  if (!flow.steps.some(s => s.id === step)) return `names no step ${step}`;
  if (flow.steps[0]?.id === step) return 'is where every case starts';
  const way = flow.moves.find(m => m.from === step && (m.choice === undefined || m.choice === as));
  if (!way) return as === undefined ? 'has no way on without a choice' : `has no way on as ${as}`;
  const moves = flow.moves.map(m =>
    m.to.includes(step) ? { ...m, to: [...new Set(m.to.flatMap(to => (to === step ? way.to : [to])))] } : m,
  );
  return { ...flow, moves };
}

// The copy goes next to the message it copies, so what is sent at one moment goes out together. No card asked for it.
function tell(flow: Flow, { message, person }: Of<'tell'>): Made {
  const m = flow.messages.find(x => x.id === message);
  if (!m) return `names no message ${message}`;
  if (!flow.people.some(p => p.id === person)) return `names no person ${person}`;
  const id = `${message}-to-${person}`;
  const copyOf = (reminder: string) => `${reminder}-to-${person}`;
  const sending = flow.reminders.filter(r => r.send === message);
  const taken =
    m.to === person ||
    flow.messages.some(x => x.id === id) ||
    sending.some(r => flow.reminders.some(x => x.id === copyOf(r.id)));
  if (taken) return `already goes to ${personName(flow, person)}`;
  return {
    ...flow,
    messages: flow.messages.flatMap(x => (x === m ? [x, { ...m, id, to: person, cards: [] }] : [x])),
    reminders: flow.reminders.flatMap(r =>
      r.send === message ? [r, { ...r, id: copyOf(r.id), send: id, cards: [] }] : [r],
    ),
  };
}

// What a field condition compares with, without the field: "over £5,000"
const compares = (c: FieldCond, flow: Flow): string =>
  condText(c, flow).slice(`${fieldLabel(flow, c.field)} is `.length);

const doneBy = (flow: Flow, step: string): string => {
  const by = flow.steps.find(s => s.id === step)?.by;
  return by === undefined ? '' : `Was done by ${personName(flow, by)}`;
};

// What the last three say of themselves: the flow's own cases keep their choices and run alone, so Cases and Time show no
// difference, and Simulate, which makes many cases, does
const NOTE = 'Shows in Simulate. The example cases in Cases and Time stay the same.';

// What a try does in words, and what it was before when it changes something that was there, as the flow it is applied to
// has it. A try that names nothing in that flow is said by the ids it names.
export function tryText(t: Try, flow: Flow): { what: string; was: string; note?: string } {
  switch (t.kind) {
    case 'number':
      return numberText(t, flow);
    case 'skip':
      return {
        what: `Skip ${stepName(flow, t.step)}${t.as === undefined ? '' : ` as ${t.as}`}`,
        was: doneBy(flow, t.step),
      };
    case 'sooner': {
      const led = [...new Set(flow.moves.filter(m => m.to.includes(t.step)).map(m => stepName(flow, m.from)))];
      return {
        what: `Start ${stepName(flow, t.step)} right after ${stepName(flow, t.after)}`,
        was: led.length === 0 ? '' : `Started after ${led.join(' and ')}`,
      };
    }
    case 'give':
      return { what: `${stepName(flow, t.step)} done by ${personName(flow, t.person)}`, was: doneBy(flow, t.step) };
    case 'off': {
      const m = flow.moves.find(x => x.id === t.move);
      if (!m) return { what: `No path ${t.move}`, was: '' };
      const when = [
        m.choice === undefined ? '' : ` on ${m.choice}`,
        m.if === undefined ? '' : ` when ${condText(m.if, flow)}`,
      ].join('');
      return {
        what: `No path from ${stepName(flow, m.from)} to ${m.to.map(to => targetName(flow, to)).join(' and ')}`,
        was: when === '' ? 'Was always taken' : `Was taken${when}`,
      };
    }
    case 'tell': {
      const m = flow.messages.find(x => x.id === t.message);
      return {
        what: `Also tell ${personName(flow, t.person)}: ${m?.subject ?? t.message}`,
        was: m ? `Was sent only to ${personName(flow, m.to)}` : '',
      };
    }
    case 'grant': {
      const had = flow.people.find(p => p.id === t.person)?.authority;
      return {
        what: `${personName(flow, t.person)} may ${t.authority.trim()}`,
        was: had === undefined ? '' : had.length === 0 ? 'Had no authority' : `Had ${had.join(', ')}`,
      };
    }
    case 'work':
    case 'wait':
      return workText(t, flow);
    case 'limit':
      return { ...limitText(t, flow), note: NOTE };
    case 'share':
      return { ...shareText(t, flow), note: NOTE };
    case 'route':
      return { ...routeText(t, flow), note: NOTE };
    default: {
      const unhandled: never = t;
      return unhandled;
    }
  }
}

function numberText(t: Of<'number'>, flow: Flow): { what: string; was: string } {
  const value = t.value;
  const odd = { what: `${t.part} ${t.id} ${t.field} ${value}`, was: '' };
  switch (`${t.part}.${t.field}`) {
    case 'moves.value': {
      const m = flow.moves.find(x => x.id === t.id);
      const c = m?.if;
      if (!m || c?.kind !== 'field' || c.op === 'set') return odd;
      const to = m.to.map(x => targetName(flow, x)).join(' and ');
      return { what: `${to} ${compares({ ...c, value }, flow)}`, was: `Was ${compares(c, flow)}` };
    }
    case 'reminders.after':
    case 'reminders.every': {
      const r = flow.reminders.find(x => x.id === t.id);
      if (!r) return odd;
      const to = flow.messages.find(x => x.id === r.send)?.to;
      const who = to === undefined ? 'someone' : personName(flow, to);
      if (t.field === 'after')
        return { what: `Remind ${who} after ${hoursText(value)}`, was: `Was ${hoursText(r.after)}` };
      const was = r.every === undefined ? 'Was once' : `Was every ${hoursText(r.every)}`;
      return { what: `Remind ${who} every ${hoursText(value)}`, was };
    }
    case 'steps.takes': {
      const s = flow.steps.find(x => x.id === t.id);
      return s ? { what: `${s.name} takes ${hoursText(value)}`, was: `Was ${hoursText(s.takes)}` } : odd;
    }
    default:
      return odd;
  }
}
