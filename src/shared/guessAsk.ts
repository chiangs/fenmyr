import type { Card } from './model.ts';
import { lengthRange, lengthText } from './timeGap.ts';

// The numbers a process prototype's Simulate tab can only guess, as the frame sends them when the person asks to take them to the
// people who know (the kit's views/guessFacts.ts), and the checklist of questions they become on the board. The frame sends
// facts and no words, so the words are Fenmyr's, and no model is asked. The frame runs code the builder wrote, so what it sends
// is read where it enters: all of it or none, every field checked, the counts and the length capped, and its words clipped to a
// line. The guesses come in the order the preview put them in, those that could change the result first.

/** One guess. `who` is the person to ask where a step or a person names one, and none for the office day when only the cases
 *  coming in follow it. When cases come in in a person's hours, `who` is that person and `hours` their hours and days as What
 *  this assumes says them. */
export type Guess =
  | { kind: 'volume'; perWeek: number; weeks: number }
  | { kind: 'busy'; fromWeek: number; toWeek: number; perWeek: number }
  | { kind: 'inProgress'; count: number }
  | { kind: 'arrive'; at: 'office' | 'always'; who?: string; hours?: string }
  | { kind: 'takes'; step: string; who?: string; hours: number }
  | { kind: 'spread'; step: string; who?: string; from: number; to: number }
  | { kind: 'work'; step: string; who?: string; hours: number; takes: number }
  | { kind: 'share'; step: string; who?: string; choice: string; share: number }
  | { kind: 'handles'; who: string; cases: number; per: 'day' | 'week' }
  | { kind: 'meets'; who: string; everyWeeks: number; upTo: number }
  | { kind: 'people'; who: string; count: number }
  | { kind: 'nolimit'; who: string; steps: string[] }
  | { kind: 'hours'; who: string[]; from: number; to: number }
  | { kind: 'field'; label: string };

/** The guesses of one process, at most `MAX_GUESSES`, and how many more there were than that. `one` and `many` are what the
 *  board calls a case and several of them. */
export type GuessSet = { process: string; one: string; many: string; guesses: Guess[]; more: number };

/** The most guesses that go on the board at once and the most their JSON may be. The preview holds to the same. */
export const MAX_GUESSES = 12;
export const MAX_GUESS_JSON = 8000;
const NAME = 120;
const MOST_MORE = 100_000;
const MOST_NUMBER = 1_000_000;
// the most steps a question about someone with no limit names
const MOST_STEPS = 12;

// not model.ts's, which sits in the cycle build.ts is in; this module is read by the page's preview
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

// A name is one line of plain words: its whitespace is a space, so a line break can't start a line of its own.
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, NAME);
const word = (x: unknown): string | null => (typeof x === 'string' && clean(x) !== '' ? clean(x) : null);
const count = (x: unknown, least: number, most: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= least && x <= most;
const amount = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= MOST_NUMBER;

function readGuess(x: unknown): Guess | null {
  if (!isRecord(x)) return null;
  switch (x.kind) {
    case 'volume':
      return amount(x.perWeek) && count(x.weeks, 1, 104)
        ? { kind: 'volume', perWeek: x.perWeek, weeks: x.weeks }
        : null;
    case 'busy': {
      const { fromWeek, toWeek, perWeek } = x;
      const rate = typeof perWeek === 'number' && perWeek >= 0 && perWeek <= MOST_NUMBER;
      return count(fromWeek, 1, 104) && count(toWeek, fromWeek, 104) && rate
        ? { kind: 'busy', fromWeek, toWeek, perWeek }
        : null;
    }
    case 'inProgress':
      return count(x.count, 1, MOST_NUMBER) ? { kind: 'inProgress', count: x.count } : null;
    case 'arrive': {
      // whose hours and which go together: both, when cases follow a person's, or neither
      const who = x.who === undefined ? undefined : word(x.who);
      const hours = x.hours === undefined ? undefined : word(x.hours);
      const own = who !== undefined && hours !== undefined && who !== null && hours !== null;
      const none = who === undefined && hours === undefined;
      return (x.at === 'office' || x.at === 'always') && (own || none)
        ? { kind: 'arrive', at: x.at, ...(own ? { who, hours } : {}) }
        : null;
    }
    case 'takes': {
      const step = word(x.step);
      const who = x.who === undefined ? undefined : word(x.who);
      const hours = x.hours;
      return step && who !== null && typeof hours === 'number' && hours >= 0 && hours <= MOST_NUMBER
        ? { kind: 'takes', step, ...(who ? { who } : {}), hours }
        : null;
    }
    case 'spread': {
      const step = word(x.step);
      const who = x.who === undefined ? undefined : word(x.who);
      const { from, to } = x;
      return step && who !== null && amount(from) && amount(to) && from <= to
        ? { kind: 'spread', step, ...(who ? { who } : {}), from, to }
        : null;
    }
    case 'work': {
      const step = word(x.step);
      const who = x.who === undefined ? undefined : word(x.who);
      const { hours, takes } = x;
      const fits = typeof hours === 'number' && typeof takes === 'number' && hours >= 0 && hours <= takes;
      return step && who !== null && fits && takes <= MOST_NUMBER
        ? { kind: 'work', step, ...(who ? { who } : {}), hours, takes }
        : null;
    }
    case 'share': {
      const [step, choice] = [word(x.step), word(x.choice)];
      const who = x.who === undefined ? undefined : word(x.who);
      const share = x.share;
      return step && choice && who !== null && typeof share === 'number' && share >= 0 && share <= 1
        ? { kind: 'share', step, ...(who ? { who } : {}), choice, share }
        : null;
    }
    case 'handles': {
      const who = word(x.who);
      return who && amount(x.cases) && (x.per === 'day' || x.per === 'week')
        ? { kind: 'handles', who, cases: x.cases, per: x.per }
        : null;
    }
    case 'meets': {
      const who = word(x.who);
      return who && count(x.everyWeeks, 1, 52) && count(x.upTo, 1, MOST_NUMBER)
        ? { kind: 'meets', who, everyWeeks: x.everyWeeks, upTo: x.upTo }
        : null;
    }
    case 'people': {
      const who = word(x.who);
      return who && count(x.count, 1, MOST_NUMBER) ? { kind: 'people', who, count: x.count } : null;
    }
    case 'nolimit': {
      const who = word(x.who);
      const steps = Array.isArray(x.steps) && x.steps.length <= MOST_STEPS ? x.steps.map(word) : [];
      const named = steps.flatMap(s => (s ? [s] : []));
      return who && named.length > 0 && named.length === steps.length ? { kind: 'nolimit', who, steps: named } : null;
    }
    case 'hours': {
      // nobody is the office day that only the cases that come in in it follow
      const names = Array.isArray(x.who) && x.who.length <= MOST_STEPS ? x.who.map(word) : null;
      const who = (names ?? []).flatMap(n => (n ? [n] : []));
      const { from, to } = x;
      const hour = (h: unknown): h is number => typeof h === 'number' && h >= 0 && h <= 24;
      return names && who.length === names.length && hour(from) && hour(to) && from < to
        ? { kind: 'hours', who, from, to }
        : null;
    }
    case 'field': {
      const label = word(x.label);
      return label ? { kind: 'field', label } : null;
    }
    default:
      return null;
  }
}

export type GuessRead = { kind: 'ok'; set: GuessSet } | { kind: 'refused'; why: string };

const UNREADABLE = 'The preview sent guesses that Fenmyr couldn’t read, so none were put on the board.';

/** What a frame sent, read where it enters. Refused as a whole, with why in words for the preview's log, when it isn't guesses
 *  about a process, has none or more than `MAX_GUESSES`, or is longer than `MAX_GUESS_JSON`: half of them on the board would
 *  read as all. */
export function readGuesses(x: unknown): GuessRead {
  if (!isRecord(x)) return { kind: 'refused', why: UNREADABLE };
  if (Array.isArray(x.guesses) && x.guesses.length > MAX_GUESSES)
    return {
      kind: 'refused',
      why: `More than ${MAX_GUESSES} guesses can’t be put on the board at once, so none were.`,
    };
  if (JSON.stringify(x).length > MAX_GUESS_JSON)
    return { kind: 'refused', why: 'Those guesses are too long to put on the board, so none were.' };
  const [process, one, many] = [word(x.process), word(x.one), word(x.many)];
  const read = Array.isArray(x.guesses) ? x.guesses.map(readGuess) : [];
  const guesses = read.flatMap(g => (g ? [g] : []));
  if (
    !process ||
    !one ||
    !many ||
    guesses.length === 0 ||
    guesses.length !== read.length ||
    !count(x.more, 0, MOST_MORE)
  )
    return { kind: 'refused', why: UNREADABLE };
  return { kind: 'ok', set: { process, one, many, guesses, more: x.more } };
}

/** The title of the checklist the guesses become. */
export const GUESS_TITLE = 'Questions about the numbers';

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const percent = (of: number): string => `${Math.round(of * 1000) / 10}%`;
const ask = (who: string | undefined, question: string): string => (who ? `${who}: ${question}` : capital(question));
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
// names, the last two joined by "and"
const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const quoted = (names: readonly string[]): string => listed(names.map(n => `“${n}”`));
// an hour of the day as a clock says it, 8.5 as 08:30
const clock = (h: number): string => {
  const minutes = Math.round(h * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};

/** The question for one guess: who to ask where that is known, what to ask and what Simulate guesses. */
export function guessItem(set: GuessSet, g: Guess): string {
  switch (g.kind) {
    case 'volume':
      return ask(
        undefined,
        `how many ${set.many} come in each week, and for how many weeks? Simulate guesses ${g.perWeek} ${g.perWeek === 1 ? set.one : set.many} a week for ${plural(g.weeks, 'week', 'weeks')}.`,
      );
    case 'busy': {
      const weeks = g.fromWeek === g.toWeek ? `week ${g.fromWeek}` : `weeks ${g.fromWeek} to ${g.toWeek}`;
      return ask(
        undefined,
        `how many ${set.many} come in a week during ${weeks}? Simulate guesses ${g.perWeek} ${g.perWeek === 1 ? set.one : set.many} a week.`,
      );
    }
    case 'inProgress':
      return ask(
        undefined,
        `how many ${set.many} are in progress at any one time? Simulate guesses ${g.count} ${g.count === 1 ? set.one : set.many}.`,
      );
    case 'arrive': {
      if (g.who !== undefined && g.hours !== undefined)
        return ask(
          undefined,
          `when do ${set.many} come in: only in ${g.who}’s hours, or at any hour? Simulate guesses in ${g.who}’s hours, ${g.hours}.`,
        );
      return ask(
        undefined,
        `when do ${set.many} come in: only in the working day, or at any hour? Simulate guesses ${g.at === 'always' ? 'at any hour of any day' : 'in the working day, Monday to Friday'}.`,
      );
    }
    case 'takes':
      return ask(g.who, `how long does “${g.step}” take? Simulate guesses ${lengthText(g.hours)}.`);
    case 'spread': {
      // in the unit of its middle, as What this assumes says it, the hundredth taking up what rounding the facts left
      const span = lengthRange(g.from, g.to, Math.round(Math.sqrt(g.from * g.to) * 100) / 100);
      return ask(g.who, `how long does “${g.step}” take at the quickest and the slowest? Simulate guesses ${span}.`);
    }
    case 'work': {
      const guess =
        g.hours === g.takes
          ? `all of its ${lengthText(g.takes)}`
          : `${lengthText(g.hours)} of its ${lengthText(g.takes)}`;
      return ask(g.who, `how much of “${g.step}” is work someone is busy for? Simulate guesses ${guess}.`);
    }
    case 'share':
      return ask(g.who, `how often does “${g.step}” lead to “${g.choice}”? Simulate guesses ${percent(g.share)}.`);
    case 'handles':
      return ask(g.who, `how many ${set.many} can be taken on in a ${g.per}? Simulate guesses ${g.cases}.`);
    case 'meets':
      return ask(
        g.who,
        `how often are meetings held, and how many ${set.many} can be taken at one? Simulate guesses ${g.everyWeeks === 1 ? 'every week' : `every ${g.everyWeeks} weeks`}, up to ${g.upTo}.`,
      );
    case 'people':
      return ask(g.who, `how many people take ${set.many} on, each one at a time? Simulate guesses ${g.count}.`);
    case 'nolimit':
      return ask(
        g.who,
        `how many ${set.many} can be taken on in a week, or how many people do ${quoted(g.steps)}? Simulate guesses no limit.`,
      );
    case 'hours': {
      const guess = `Simulate guesses ${clock(g.from)} to ${clock(g.to)}.`;
      if (g.who.length === 0)
        return ask(undefined, `in what hours of the day do ${set.many} come in, Monday to Friday? ${guess}`);
      return ask(undefined, `what hours do ${listed(g.who)} work, on the days they work? ${guess}`);
    }
    case 'field':
      return ask(
        undefined,
        `how does “${g.label}” vary from one ${set.one} to the next? Simulate uses the example cases.`,
      );
    default: {
      const unhandled: never = g;
      return unhandled;
    }
  }
}

/** The checklist for a set of guesses: its title, an item for each in the order they came, and what Myra says once it is on the
 *  board, which says when there were more than went on it. */
export function guessCard(set: GuessSet): { title: string; items: string[]; say: string } {
  const n = set.guesses.length;
  const first = `I’ve put ${plural(n, 'question', 'questions')} about the numbers on the board, the guesses that could change the result first.`;
  const rest =
    set.more > 0
      ? ` ${plural(set.more, 'more guess', 'more guesses')} ${set.more === 1 ? 'isn’t' : 'aren’t'} on it, as they move the result least.`
      : '';
  return { title: GUESS_TITLE, items: set.guesses.map(g => guessItem(set, g)), say: first + rest };
}

/** The checklist already on the board for these questions, or none: a checklist of questions with this title in which each
 *  question is the start of an item, since the person adds what they hear to an item and may add more. The first on the board
 *  when there are several. */
export function askedFor(cards: readonly Card[], items: readonly string[]): string | undefined {
  return cards.find(
    c =>
      c.type === 'checklist' &&
      c.asks === true &&
      c.title === GUESS_TITLE &&
      items.every(q => (c.items ?? []).some(i => i.t.startsWith(q))),
  )?.id;
}
