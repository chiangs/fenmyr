import { type Assumption, assumptions, keyOf } from '../engine/assumptions.ts';
import type { CardNames } from '../engine/cardNames.ts';
import type { Flow } from '../engine/flow.ts';
import { spanOfDay } from '../engine/hours.ts';
import {
  arriveText,
  busyRate,
  busyWeeks,
  handlesWords,
  inProgressText,
  meetsWords,
  mixValues,
  peopleText,
  peopleWords,
  percent,
  volumeText,
} from '../engine/numberWords.ts';
import { sharesAt } from '../engine/shares.ts';
import { personName, stepName } from '../engine/words.ts';
import type { Guessed } from './guessMoves.ts';
import { andList } from './roleWords.ts';
import { namesOf } from './simDone.ts';
import { fromWords } from './simFrom.ts';
import { spanText, timeText, workScale } from './simTime.ts';
import { workedIn } from './workedWords.ts';

// What Simulate assumes, in words: each number the runs are made from, its value, where it came from (the card by the name the
// board gives it when Fenmyr has said, or else that a card said it, never a made-up name) and, for a number nobody said, why
// it is a guess. A number the person set says so and what it was, and the boxes that change it are named here for the panel to
// draw. The line beside the headline that says how much rests on guesses is made here too. Pure.

/** What a row can be changed with, by the boxes the panel draws for it. A share is changed through the control of one of
 *  the moves that make its choice (`key`), and the others at its step follow (engine/shareMoves.ts). Someone with no limit
 *  is given one. A step's work is set in hours, or in its role's working days and weeks, none being shown while all of it is
 *  work, and a role's people by how many. How far a step's time varies is set by its
 *  two ends in hours, and the hours a role works, or with no `person` ('') the office day, by the hours of the day, the
 *  office day being no one's work (`office`) when only the cases coming in follow it. */
export type Edit =
  | { kind: 'volume'; one: string; many: string; perWeek: number; weeks: number }
  | { kind: 'takes'; step: string; name: string; hours: number }
  | { kind: 'work'; step: string; name: string; hours: number | undefined }
  | { kind: 'spread'; step: string; name: string; from: number; to: number }
  | { kind: 'hours'; person: string; name: string; from: number; to: number; office?: true }
  | { kind: 'people'; person: string; name: string; count: number }
  | { kind: 'share'; key: string; step: string; choice: string; of: number }
  | { kind: 'nolimit'; person: string; name: string }
  | { kind: 'handles'; person: string; name: string; cases: number; per: 'day' | 'week' }
  | { kind: 'meets'; person: string; name: string; everyWeeks: number; upTo: number };

/** One number: `key` is the same for the same number in another flow of the process, `edit` what changes it (none when a change
 *  being tried sets it, or it is no number to change), and `was` what the cards or the request said where the person set
 *  another. */
export type Row = {
  key: string;
  label: string;
  value: string;
  where: string;
  guess: boolean;
  edit?: Edit;
  was?: string;
};
/** Someone with no limit that is no guess, and what they had before the person took it away, when they had one. */
type Free = { id: string; name: string; was?: string };
export type Assumed = { top: string; rows: Row[]; nolimit: string | null; free: Free[] };
/** What else the words come from: what the board calls its cards, the flow as it was written (before any control), and the
 *  flow as the controls set it with nothing being tried, to tell a number a change being tried sets. */
export type Context = { names?: CardNames | null; written?: Flow; base?: Flow };

// what a number nobody said is called, and why it is a guess
function guessWhy(flow: Flow, a: Assumption): string {
  switch (a.kind) {
    case 'volume':
      return 'No card says how many come in';
    case 'busy':
      return 'No card says how many come in then';
    case 'inProgress':
      return 'No card says how many are in progress';
    case 'arrive':
      return `No card says when they come in, so ${a.value === 'always' ? 'at any hour' : 'in the office day'}`;
    case 'takes':
      return 'No card says how long it takes';
    case 'spread':
      return a.given ? 'No card says how much it varies' : 'No card says how much it varies, so it varies a little';
    case 'work': {
      if (!a.whole) return 'No card says how much of it is work';
      return `No card says how much of it is work, so someone is busy for ${workedIn(flow, a.id, a.value).busyFor}`;
    }
    case 'field':
      return 'No card says how it varies, so the example cases are used';
    case 'choice':
      return a.from === 'even' ? 'No card says how often, so the choices share evenly' : 'No card says how often';
    case 'handles':
      return 'No card says what they can take on';
    case 'meets':
      return 'No card says when they meet';
    case 'people':
      return 'No card says how many people they are';
    case 'nolimit':
      return 'No card says what they can take on, so nothing waits for them';
    case 'hours':
      return a.people.length === 0
        ? 'No card says what hours the office day is'
        : 'No card says when they work, so an office day';
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

// where a number came from: a control the person moved, one that moved with it, the cards that said it, or the request they
// gave it in
function whereFrom(flow: Flow, a: Assumption, names: CardNames | null): string {
  if (a.guess) return guessWhy(flow, a);
  if (a.source === 'control') return 'You set this';
  if (a.kind === 'choice' && a.source === 'moved') {
    const set = sharesAt(flow, a.id).flatMap(s => (s.from === 'control' ? [s.choice] : []));
    return `Moves with ${andList(set)} so these add up to 100%`;
  }
  if (a.kind === 'choice' && a.from === 'rest') return 'What the other choices leave';
  if (a.cards.length > 0) return fromWords(flow, a.cards, names);
  return a.source === 'request' ? 'You gave this in a request' : fromWords(flow, a.cards, names);
}

// a number as it follows "Was"
function wasWords(flow: Flow, a: Assumption | undefined): string {
  if (!a || a.kind === 'nolimit') return 'no limit';
  switch (a.kind) {
    case 'volume':
      return volumeText(a.value);
    case 'busy':
      return `${a.value.perWeek} a week`;
    case 'inProgress':
      return String(a.value.count);
    case 'arrive':
      return arriveText(a.value);
    case 'takes':
      return timeText(a.value);
    case 'work':
      return a.whole ? 'all of it' : timeText(a.value, undefined, workScale(flow, a.id));
    case 'spread':
      return spanText(a.value.from, a.value.to);
    case 'field':
      return 'the example cases';
    case 'choice':
      return percent(a.value);
    case 'handles':
      return `${a.value.cases} a ${a.value.per}`;
    case 'meets':
      return `every ${a.value.everyWeeks} weeks, up to ${a.value.upTo}`;
    case 'people':
      return peopleText(a.value.count);
    case 'hours':
      return spanOfDay(a.value);
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

// what a number was before the person set another, with where it came from: none when it was none
function wasLine(written: Flow, before: Assumption | undefined, names: CardNames | null): string | undefined {
  if (before === undefined) return undefined;
  if (before.kind === 'nolimit') return 'Was no limit';
  return `Was ${wasWords(written, before)}. ${whereFrom(written, before, names)}`;
}

function rowOf(flow: Flow, a: Assumption, names: CardNames | null): Row | undefined {
  const row = (label: string, value: string, edit?: Edit): Row => ({
    key: keyOf(a),
    label,
    value,
    where: whereFrom(flow, a, names),
    guess: a.guess,
    ...(edit ? { edit } : {}),
  });
  switch (a.kind) {
    case 'volume': {
      const { one, many, perWeek, weeks } = a.value;
      return row('How many come in', volumeText(a.value), { kind: 'volume', one, many, perWeek, weeks });
    }
    case 'busy':
      return flow.volume && row(`How many come in, ${busyWeeks(a.value)}`, busyRate(flow.volume, a.value));
    case 'inProgress':
      return flow.volume && row('Already in progress as it starts', inProgressText(flow.volume, a.value));
    case 'arrive':
      return row('When they come in', arriveText(a.value));
    case 'takes': {
      const name = stepName(flow, a.id);
      return row(name, `takes ${timeText(a.value)}`, { kind: 'takes', step: a.id, name, hours: a.value });
    }
    case 'spread': {
      const name = stepName(flow, a.id);
      const { from, to } = a.value;
      return row(name, `8 in 10 visits take ${spanText(from, to)}`, { kind: 'spread', step: a.id, name, from, to });
    }
    case 'work': {
      const name = stepName(flow, a.id);
      // all of the hours its role works in a step's time is no figure of work: a number typed in its box says some of them
      if (a.whole) return row(name, 'all of it', { kind: 'work', step: a.id, name, hours: undefined });
      const value = a.value === 0 ? 'no work' : `${timeText(a.value, undefined, workScale(flow, a.id))} of work`;
      return row(name, value, { kind: 'work', step: a.id, name, hours: a.value });
    }
    case 'field': {
      const field = flow.fields.find(f => f.id === a.id);
      return row(field?.label ?? a.id, field && a.value ? mixValues(flow, field, a.value) : 'The example cases');
    }
    case 'choice': {
      const move = flow.moves.find(m => m.from === a.id && m.choice === a.choice);
      const label = `${a.choice}, after ${stepName(flow, a.id)}`;
      const edit: Edit | undefined = move
        ? { kind: 'share', key: `flow.moves.${move.id}.share`, step: a.id, choice: a.choice, of: a.value }
        : undefined;
      return row(label, percent(a.value), edit);
    }
    case 'handles':
      return row(personName(flow, a.id), handlesWords(a.value), {
        kind: 'handles',
        person: a.id,
        name: personName(flow, a.id),
        cases: a.value.cases,
        per: a.value.per,
      });
    case 'meets':
      return row(personName(flow, a.id), meetsWords(a.value), {
        kind: 'meets',
        person: a.id,
        name: personName(flow, a.id),
        everyWeeks: a.value.everyWeeks,
        upTo: a.value.upTo,
      });
    case 'people': {
      const name = personName(flow, a.id);
      return row(name, peopleWords(a.value), { kind: 'people', person: a.id, name, count: a.value.count });
    }
    case 'nolimit': {
      const name = personName(flow, a.id);
      return a.guess ? row(name, 'No limit', { kind: 'nolimit', person: a.id, name }) : undefined;
    }
    case 'hours': {
      // the office day that nobody works by is the one cases come in in
      if (a.people.length === 0)
        return row('The office day', `from ${spanOfDay(a.value)}`, {
          kind: 'hours',
          person: '',
          name: 'The office day',
          ...a.value,
          office: true,
        });
      const who = andList(a.people.map(p => personName(flow, p)));
      const edit: Edit = { kind: 'hours', person: a.id, name: who, ...a.value };
      return row(who, `${a.id === '' ? 'work' : 'works'} ${spanOfDay(a.value)}`, edit);
    }
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

/** Every number the runs are made from as a row, who has no limit that is no guess at the end, and the line at the top that
 *  says how many are guesses. A flow with no volume has none. A number the person set, which the flow as it was written (`written`) has
 *  another of, says what it was and the cards that said it. */
export function assumedOf(flow: Flow, context: Context = {}): Assumed {
  const { names = null, written, base } = context;
  const list = assumptions(flow);
  const was = new Map((written ? assumptions(written) : []).map(a => [keyOf(a), a]));
  const basis = base ? new Map(assumedOf(base, { names }).rows.map(r => [r.key, r.value])) : undefined;
  const rows = list.flatMap(a => {
    const row = rowOf(flow, a, names);
    if (!row) return [];
    const before = was.get(keyOf(a));
    // a number a change being tried sets is that change's to undo, and no box here changes it. A guess it moves, such as the
    // choices that share evenly what a share it sets leaves, is still a guess, so it says why and is not said to be set. A
    // guess the change only brings in, such as no limit for someone it puts on the main path, is a guess like any other.
    const moved = basis !== undefined && basis.get(row.key) !== row.value;
    if (moved && !row.guess) {
      const { edit: _tried, ...rest } = row;
      return [{ ...rest, where: 'Set by a change you are trying' }];
    }
    if (moved && basis.has(row.key)) {
      const { edit: _tried, ...rest } = row;
      return [{ ...rest, where: `${row.where}, and a change you are trying moves it` }];
    }
    // a limit the person took away leaves no limit, which says what it was
    const set = a.source === 'control' || (a.kind === 'nolimit' && before?.kind !== 'nolimit');
    // saying all of it to the guess of all of it changes nothing it could say it was: the answer is that the guess is right
    const same = a.kind === 'work' && a.whole && before?.kind === 'work' && before.whole;
    const told = written && set && !same ? wasLine(written, before, names) : undefined;
    return [{ ...row, ...(told ? { was: told } : {}) }];
  });
  const { guesses } = countOf(rows);
  const free = list.flatMap(a => {
    if (a.kind !== 'nolimit' || a.guess) return [];
    const before = was.get(keyOf(a));
    const name = personName(flow, a.id);
    const had =
      written && before && before.kind !== 'nolimit'
        ? `${name} had a limit: ${wasWords(written, before)}. ${whereFrom(written, before, names)}`
        : undefined;
    return [{ id: a.id, name, ...(had ? { was: had } : {}) }];
  });
  const top =
    guesses === 0
      ? `None of these ${rows.length} is a guess.`
      : `${guesses} of these ${rows.length} ${guesses === 1 ? 'is a guess' : 'are guesses'}. The results are only as good as ${guesses === 1 ? 'it is' : 'they are'}.`;
  return { top, rows, nolimit: free.length === 0 ? null : `No limit: ${free.map(f => f.name).join(', ')}`, free };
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
      return `when ${many} come in (${a.value === 'always' ? 'at any hour' : 'in the office day'})`;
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

/** How many of the numbers are guesses, of how many: what Assumptions counts at its top, and every result says beside it. */
const countOf = (rows: readonly Row[]): { guesses: number; numbers: number } => ({
  guesses: rows.filter(r => r.guess).length,
  numbers: rows.length,
});

/** The line beside the headline: how many of the numbers are guesses, of how many, and one of them: the one that moves the
 *  result most of those that could change it, once trying them (`guessed`) says, else the first guess a case meets; or that
 *  none is. This is how sure the numbers are, which the ranges, being luck between runs, don't say. None with no numbers. */
export function guessLine(flow: Flow, guessed?: Guessed): string | undefined {
  const { guesses, numbers } = countOf(assumedOf(flow).rows);
  if (numbers === 0) return undefined;
  const first = guessed?.effects.find(e => e.matters)?.guess ?? assumptions(flow).find(a => a.guess);
  if (guesses === 0 || !first) return `None of the ${numbers} numbers this rests on is a guess.`;
  const rests = guesses === 1 ? `1 guess of ${numbers} numbers:` : `${guesses} guesses of ${numbers} numbers, such as`;
  return `This rests on ${rests} ${guessOf(flow, first)}. A different number could change it.`;
}
