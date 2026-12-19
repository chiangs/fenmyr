import type { Flow, Move, Person, Reminder, Step } from './flow.ts';
import { limitMade } from './limitTry.ts';
import { routeMade } from './routeTry.ts';
import { shareMade } from './shareTry.ts';
import { startedBy } from './sooner.ts';
import { applyTries, type Try } from './tries.ts';
import { workMade } from './workTry.ts';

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

// the id of a step or an end and the ids of the parts of `after` that stand for it
function stepIds(before: Flow, after: Flow, id: string): string[] {
  const was = [...before.steps, ...before.ends].find(x => x.id === id);
  const now = [...after.steps, ...after.ends];
  return (was ? standing(now, was).map(x => x.id) : []).concat(id);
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
    case 'work':
    case 'wait': {
      const step = find(before.steps, t.step);
      return step !== undefined && workMade(t, want, standing(after.steps, step));
    }
    case 'limit': {
      const person = find(before.people, t.person);
      return person !== undefined && limitMade(t, standing(after.people, person));
    }
    case 'share':
      return shareMade(t, after, stepIds(before, after, t.step));
    case 'route':
      return routeMade(t, want, after, stepIds(before, after, t.step), stepIds(before, after, t.to));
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
 *  condition, a message goes to the person it is told to, the person holds the authority, and a step's work or waiting cut
 *  leaves it with the work and the time the tries do. A part is found by its id, or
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
