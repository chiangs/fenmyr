import { type Assumption, assumptions } from '../engine/assumptions.ts';
import type { Flow } from '../engine/flow.ts';
import { handlesWords, meetsWords, mixValues, percent, volumeText } from '../engine/numberWords.ts';
import { personName, stepName } from '../engine/words.ts';
import { andList } from './roleWords.ts';
import { namesOf } from './simDone.ts';

// What Simulate assumes, in words: each number the runs are made from, its value, where it came from (the card's own title when
// the flow can say it, or else that a card said it, never a made-up name) and, for a number nobody said, why it is a guess. The
// line beside the headline that says how much rests on guesses is made here too. Read only. Pure.

type Row = { label: string; value: string; where: string; guess: boolean };
export type Assumed = { top: string; rows: Row[]; nolimit: string | null };

// the title of a board card, when a part of the flow was made from that card alone and so has its name
function titleOf(flow: Flow, card: string): string | undefined {
  const named = [
    ...[...flow.steps, ...flow.people, ...flow.ends, ...flow.orgs].map(p => ({ cards: p.cards, name: p.name })),
    ...flow.fields.map(f => ({ cards: f.cards, name: f.label })),
    ...flow.cases.map(c => ({ cards: c.cards, name: c.name })),
  ];
  return named.find(p => p.cards.length === 1 && p.cards[0] === card)?.name;
}

function fromWords(flow: Flow, cards: string[]): string {
  const titles = cards.map(c => titleOf(flow, c));
  if (titles.every(t => t !== undefined)) return `From ${andList(titles.map(t => `“${t}”`))}`;
  return cards.length === 1 ? 'From a card on the board' : `From ${cards.length} cards on the board`;
}

// what a number nobody said is called, and why it is a guess
function guessWhy(a: Assumption): string {
  switch (a.kind) {
    case 'volume':
      return 'No card says how many come in';
    case 'field':
      return 'No card says how it varies, so the example cases are used';
    case 'choice':
      return a.from === 'even' ? 'No card says how often, so the choices share evenly' : 'No card says how often';
    case 'handles':
      return 'No card says what they can take on';
    case 'meets':
      return 'No card says when they meet';
    case 'nolimit':
      return '';
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

// where a number came from: a control the person moved, the cards that said it, or the request they gave it in
function whereFrom(flow: Flow, a: Assumption): string {
  if (a.guess) return guessWhy(a);
  if (a.source === 'control') return 'You set this';
  if (a.kind === 'choice' && a.from === 'rest') return 'What the other choices leave';
  if (a.cards.length > 0) return fromWords(flow, a.cards);
  return a.source === 'request' ? 'You gave this in a request' : fromWords(flow, a.cards);
}

function rowOf(flow: Flow, a: Assumption): Row | undefined {
  const row = (label: string, value: string): Row => ({ label, value, where: whereFrom(flow, a), guess: a.guess });
  switch (a.kind) {
    case 'volume':
      return row('How many come in', volumeText(a.value));
    case 'field': {
      const field = flow.fields.find(f => f.id === a.id);
      return row(field?.label ?? a.id, field && a.value ? mixValues(flow, field, a.value) : 'The example cases');
    }
    case 'choice':
      return row(`${a.choice}, after ${stepName(flow, a.id)}`, percent(a.value));
    case 'handles':
      return row(personName(flow, a.id), handlesWords(a.value));
    case 'meets':
      return row(personName(flow, a.id), meetsWords(a.value));
    case 'nolimit':
      return undefined;
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

/** Every number the runs are made from as a row, what has no limit in one line at the end, and the line at the top that says
 *  how many are guesses. A flow with no volume has none. */
export function assumedOf(flow: Flow): Assumed {
  const list = assumptions(flow);
  const rows = list.flatMap(a => rowOf(flow, a) ?? []);
  const guesses = rows.filter(r => r.guess).length;
  const free = list.flatMap(a => (a.kind === 'nolimit' ? [personName(flow, a.id)] : []));
  const top =
    guesses === 0
      ? `None of these ${rows.length} is a guess.`
      : `${guesses} of these ${rows.length} ${guesses === 1 ? 'is a guess' : 'are guesses'}. The results are only as good as ${guesses === 1 ? 'it is' : 'they are'}.`;
  return { top, rows, nolimit: free.length === 0 ? null : `No limit: ${free.join(', ')}` };
}

// what the first guess is of, as a part of a sentence
function guessOf(flow: Flow, a: Assumption): string {
  const { many } = namesOf(flow);
  switch (a.kind) {
    case 'volume':
      return `how many ${many} come in (${a.value.perWeek} a week)`;
    case 'field':
      return `how ${flow.fields.find(f => f.id === a.id)?.label ?? a.id} varies`;
    case 'choice':
      return `how often ${stepName(flow, a.id)} leads to ${a.choice} (${percent(a.value)})`;
    case 'handles':
      return `what ${personName(flow, a.id)} can handle (${a.value.cases} a ${a.value.per})`;
    case 'meets':
      return `when ${personName(flow, a.id)} meets (every ${a.value.everyWeeks} weeks, up to ${a.value.upTo})`;
    case 'nolimit':
      return '';
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

/** The line beside the headline when any number is a guess: how many, and the first one a case meets. None when none is. */
export function guessLine(flow: Flow): string | undefined {
  const guessed = assumptions(flow).filter(a => a.guess);
  const first = guessed[0];
  if (!first) return undefined;
  const rests = guessed.length === 1 ? 'a guess:' : `${guessed.length} guesses, such as`;
  return `This rests on ${rests} ${guessOf(flow, first)}. A different number could change it.`;
}
