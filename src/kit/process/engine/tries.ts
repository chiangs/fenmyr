import { hoursText } from './cond.ts';
import { diffFlows } from './diff.ts';
import type { Cond, Flow, Move, Person, Reminder, Step } from './flow.ts';
import { soonerFlow, startedBy } from './sooner.ts';
import { withTweaks } from './tweaks.ts';
import { condText, fieldLabel, personName, stepName, targetName } from './words.ts';

// A change the person tries on a process to see what it does to the same cases, as data. applyTries gives the flow the
// changes make, one after another, each on the flow the ones before it made, so the same cases can be run on both and
// compared (score.ts); tryText says each in plain words for the list of changes. Pure, and never changes the flow it is
// given. A try that names nothing, can't be done or would change nothing is left out and listed with why.
//
// - number    one number of a part: what a move's condition compares with (`value`), the hours before a reminder
//             (`after`) or between its repeats (`every`), or the hours a step `takes`, set as flow.<part>.<id>.<field> is
//             by a control (tweaks.ts), with the same rules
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
  | { kind: 'grant'; person: string; authority: string };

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

// What a try does in words, and what it was before when it changes something that was there, as the flow it is applied to
// has it. A try that names nothing in that flow is said by the ids it names.
export function tryText(t: Try, flow: Flow): { what: string; was: string } {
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

type Raw = Record<string, unknown>;
const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string' && x !== '';

// the fields of each part a number can be, as tweaks.ts has them
const NUMBERS: Record<string, readonly string[]> = {
  moves: ['value'],
  reminders: ['after', 'every'],
  steps: ['takes'],
};

function readNumber(x: Raw): Try | null {
  const { part, id, field, value } = x;
  if (!isText(id) || typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (part !== 'moves' && part !== 'reminders' && part !== 'steps') return null;
  if (field !== 'value' && field !== 'after' && field !== 'every' && field !== 'takes') return null;
  return NUMBERS[part]?.includes(field) ? { kind: 'number', part, id, field, value } : null;
}

function readTry(x: unknown): Try | null {
  if (!isRecord(x)) return null;
  switch (x.kind) {
    case 'number':
      return readNumber(x);
    case 'skip':
      if (!isText(x.step) || (x.as !== undefined && !isText(x.as))) return null;
      return { kind: 'skip', step: x.step, ...(x.as === undefined ? {} : { as: x.as }) };
    case 'sooner':
      return isText(x.step) && isText(x.after) ? { kind: 'sooner', step: x.step, after: x.after } : null;
    case 'give':
      return isText(x.step) && isText(x.person) ? { kind: 'give', step: x.step, person: x.person } : null;
    case 'off':
      return isText(x.move) ? { kind: 'off', move: x.move } : null;
    case 'tell':
      return isText(x.message) && isText(x.person) ? { kind: 'tell', message: x.message, person: x.person } : null;
    case 'grant':
      return isText(x.person) && isText(x.authority)
        ? { kind: 'grant', person: x.person, authority: x.authority }
        : null;
    default:
      return null;
  }
}

/** A list of tries from outside the kit, such as the list Fenmyr is sent to check a build against: each as the panel makes
 *  it, a number only of a part's field a control can set. Null when it is not a list or any entry is not a try. */
export function readTries(x: unknown): Try[] | null {
  if (!Array.isArray(x)) return null;
  const tries = x.map(readTry);
  return tries.every(t => t !== null) ? tries : null;
}

// A part of a flow and the cards it came from. A build may replace a part under an id of its own, so one that is not there
// by its id stands in the part's place when it was made from the same cards.
type Parted = { id: string; cards: string[] };
const sameCards = (a: string[], b: string[]) => a.length > 0 && a.length === b.length && a.every(c => b.includes(c));
function standing<T extends Parted>(list: T[], was: Parted): T[] {
  const same = list.filter(x => x.id === was.id);
  return same.length > 0 ? same : list.filter(x => sameCards(x.cards, was.cards));
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameWay = (a: Move, b: Move) =>
  a.from === b.from && sameJson(a.to, b.to) && a.choice === b.choice && sameJson(a.if, b.if);
const comparedWith = (m: Move) => (m.if?.kind === 'field' ? m.if.value : undefined);

// whether the part of `after` that stands for `was` has the field as `want` has it
function sameField<T extends Parted>(was: T | undefined, want: T | undefined, after: T[], read: (x: T) => unknown) {
  return was !== undefined && want !== undefined && standing(after, was).some(x => read(x) === read(want));
}

// `t` has been made to `before` as `want` has it, in `after`
function isMade(before: Flow, t: Try, want: Flow, after: Flow): boolean {
  const find = <T extends { id: string }>(list: T[], id: string) => list.find(x => x.id === id);
  switch (t.kind) {
    case 'number':
      switch (`${t.part}.${t.field}`) {
        case 'moves.value':
          return sameField(find(before.moves, t.id), find(want.moves, t.id), after.moves, comparedWith);
        case 'reminders.after':
        case 'reminders.every': {
          const read = (r: Reminder) => r[t.field === 'every' ? 'every' : 'after'];
          return sameField(find(before.reminders, t.id), find(want.reminders, t.id), after.reminders, read);
        }
        case 'steps.takes':
          return sameField(find(before.steps, t.id), find(want.steps, t.id), after.steps, (s: Step) => s.takes);
        default:
          return false;
      }
    case 'skip': {
      const step = find(before.steps, t.step);
      const ids = (step ? standing(after.steps, step).map(s => s.id) : []).concat(t.step);
      return !after.moves.some(m => ids.some(id => m.to.includes(id)));
    }
    case 'sooner': {
      const ids = (id: string) => {
        const was = find(before.steps, id);
        return (was ? standing(after.steps, was).map(s => s.id) : []).concat(id);
      };
      const [starts, started] = [ids(t.after), ids(t.step)];
      // each way a case went on from `after` towards the step, by its choice and condition, now goes to the step as well
      const goes = startedBy(before, t.step, t.after).every(way =>
        after.moves.some(
          m =>
            starts.includes(m.from) &&
            m.choice === way.choice &&
            sameJson(m.if, way.if) &&
            m.to.some(to => started.includes(to)),
        ),
      );
      // and what the step leads to holds for it, or it would start for each that reaches it and not once for all
      const leads = before.moves.filter(m => m.from === t.step).flatMap(m => m.to);
      const waits = before.steps.filter(s => leads.includes(s.id));
      return goes && waits.every(s => standing(after.steps, s).some(x => x.join));
    }
    case 'give':
      return sameField(find(before.steps, t.step), find(want.steps, t.step), after.steps, (s: Step) => s.by);
    case 'off': {
      const move = find(before.moves, t.move);
      return move !== undefined && !after.moves.some(m => sameWay(m, move));
    }
    case 'tell': {
      const subject = find(before.messages, t.message)?.subject;
      return after.messages.some(m => m.subject === subject && m.to === t.person);
    }
    case 'grant': {
      const authority = (p: Person) => p.authority.includes(t.authority.trim());
      const person = find(before.people, t.person);
      return person !== undefined && standing(after.people, person).some(authority);
    }
    default: {
      const unhandled: never = t;
      return unhandled;
    }
  }
}

/** Which of the tries a build made, found by comparing the flow before it with the flow after, each as the controls set
 *  them. A try is made when the flow after does what the tries do to the flow before, to the field they touch: a number is
 *  the value the tries leave there, a skipped step has no move into it, a step started sooner has each way on from the step
 *  it starts after, by choice and condition, going to it as well and each step it leads to holding for it (`join`), a given
 *  step is done by that person, a path turned off has no move from the same step to the same places on the same choice and
 *  condition, a message goes to the person it is told to, and the person holds the authority. A part is found by its id, or
 *  when the build replaced it under another, by the same cards. A try that does nothing to the flow before (it names
 *  nothing there, or changes nothing) was nothing for the build to make and is in neither list. */
export function triesMade(before: Flow, tries: Try[], after: Flow): { made: Try[]; missed: Try[] } {
  const done = applyTries(before, tries),
    left = new Set(done.ignored.map(i => i.try)),
    made: Try[] = [],
    missed: Try[] = [];
  for (const t of tries) if (!left.has(t)) (isMade(before, t, done.flow, after) ? made : missed).push(t);
  return { made, missed };
}
