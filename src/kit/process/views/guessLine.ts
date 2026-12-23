import { type Assumption, assumptions } from '../engine/assumptions.ts';
import type { Flow } from '../engine/flow.ts';
import { spanOfDay } from '../engine/hours.ts';
import { mainOrder } from '../engine/mainPath.ts';
import { busyWeeks, percent } from '../engine/numberWords.ts';
import { personName, stepName } from '../engine/words.ts';
import type { Guessed } from './guessMoves.ts';
import { assumedOf, countOf } from './simAssume.ts';
import { busyOf } from './simBusy.ts';
import { type Done, namesOf } from './simDone.ts';
import { spanText, timeText, workScale } from './simTime.ts';
import { workedIn } from './workedWords.ts';

// The line beside Simulate's headline, which says how much of what it shows rests on a guess and names one. Pure.

// when cases come in, as a guess names it: when their first person works, or the office day, or any hour
function arriveGuess(flow: Flow, a: Extract<Assumption, { kind: 'arrive' }>): string {
  if (a.who !== undefined) return `when ${personName(flow, a.who)} works`;
  return a.value === 'always' ? 'at any hour' : 'in the office day';
}

// what the first guess is of, as a part of a sentence
function guessOf(flow: Flow, a: Assumption): string {
  const { many } = namesOf(flow);
  switch (a.kind) {
    case 'volume':
      return `how many ${many} come in (${a.value.perWeek} a week)`;
    case 'busy':
      return `how many ${many} come in during ${busyWeeks(a.value)} (${a.value.perWeek} a week)`;
    case 'inProgress':
      return `how many ${many} are in progress at once (${a.value.count})`;
    case 'arrive':
      return `when ${many} come in (${arriveGuess(flow, a)})`;
    case 'takes':
      return `how long ${stepName(flow, a.id)} takes (${timeText(a.value)})`;
    case 'spread':
      return `how much ${stepName(flow, a.id)} varies (${spanText(a.value.from, a.value.to)})`;
    case 'work': {
      const value = a.whole
        ? workedIn(flow, a.id, a.value).busyFor
        : timeText(a.value, undefined, workScale(flow, a.id));
      return `how much of ${stepName(flow, a.id)} is work (${value})`;
    }
    case 'field':
      return `how ${flow.fields.find(f => f.id === a.id)?.label ?? a.id} varies`;
    case 'choice':
      return `how often ${stepName(flow, a.id)} leads to ${a.choice} (${percent(a.value)})`;
    case 'handles':
      return `what ${personName(flow, a.id)} can handle (${a.value.cases} a ${a.value.per})`;
    case 'meets':
      return `when ${personName(flow, a.id)} meets (every ${a.value.everyWeeks} weeks, up to ${a.value.upTo})`;
    case 'people':
      return `how many people ${personName(flow, a.id)} are (${a.value.count})`;
    case 'nolimit':
      return `what ${personName(flow, a.id)} can take on (no limit)`;
    case 'hours':
      return a.people.length === 0
        ? `what hours the office day is (${spanOfDay(a.value)})`
        : `when people work (${spanOfDay(a.value)})`;
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

// what a guess is of: a step (its time, how far that varies, its work, or a choice at it) and the people whose limit or hours it
// is, none for the rest
function ofGuess(a: Assumption): { step?: string; people: readonly string[] } {
  switch (a.kind) {
    case 'takes':
    case 'spread':
    case 'work':
    case 'choice':
      return { step: a.id, people: [] };
    case 'handles':
    case 'meets':
    case 'people':
    case 'nolimit':
      return { people: [a.id] };
    case 'hours':
      return { people: a.people };
    case 'volume':
    case 'busy':
    case 'inProgress':
    case 'arrive':
    case 'field':
      return { people: [] };
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

// the guess to name when trying them hasn't said which moves the result: a number, on the busiest step, which is the first step
// on the main path of the person cases wait for (`waitedFor`), else the one that takes longest; of the step itself, else of its
// person; else the first number there is, else the first guess. When cases come in and how a field varies have no number to
// name, so a different one is a different answer, and they are named last.
function firstGuess(flow: Flow, waitedFor: string | undefined): Assumption | undefined {
  const all = assumptions(flow).filter(a => a.guess);
  const numbers = all.filter(a => a.kind !== 'arrive' && a.kind !== 'field');
  const main = mainOrder(flow);
  const step = (id: string) => flow.steps.find(s => s.id === id);
  const waited = waitedFor === undefined ? undefined : main.find(id => step(id)?.by === waitedFor);
  const longest = main.toSorted((a, b) => (step(b)?.takes ?? 0) - (step(a)?.takes ?? 0))[0];
  const busiest = waited ?? longest;
  const by = busiest === undefined ? undefined : step(busiest)?.by;
  const ofStep = numbers.find(a => busiest !== undefined && ofGuess(a).step === busiest);
  const ofPerson = numbers.find(a => by !== undefined && ofGuess(a).people.includes(by));
  return ofStep ?? ofPerson ?? numbers[0] ?? all[0];
}

/** The person How busy people are names, whom cases wait for, or none when it names nobody. */
export const waitingOn = (done: Done): string | undefined => busyOf(done)?.rows.find(r => r.named)?.person;

/** The line beside the headline: how many of the numbers are guesses, of how many, and one of them: the one that moves the
 *  result most of those that could change it, once trying them (`guessed`) says, else a guess that is a number on the busiest
 *  step, which is the first step on the main path of the person cases wait for (`waitedFor`) or else the one that takes
 *  longest; or that none is. This is how sure the numbers are, which the ranges, being luck between runs, don't say. None with
 *  no numbers. */
export function guessLine(flow: Flow, guessed?: Guessed, waitedFor?: string): string | undefined {
  const { guesses, numbers } = countOf(assumedOf(flow).rows);
  if (numbers === 0) return undefined;
  const first = guessed?.effects.find(e => e.matters)?.guess ?? firstGuess(flow, waitedFor);
  if (guesses === 0 || !first) return `None of the ${numbers} numbers this rests on is a guess.`;
  const rests = guesses === 1 ? `1 guess of ${numbers} numbers:` : `${guesses} guesses of ${numbers} numbers, such as`;
  const could = first.kind === 'arrive' || first.kind === 'field' ? 'answer' : 'number';
  return `This rests on ${rests} ${guessOf(flow, first)}. A different ${could} could change it.`;
}
