// How long a process's cases wait, as the preview's frame sends it after each simulation of the process as it is (the kit's
// views/waitFacts.ts), and the marks Fenmyr draws from it on the board's cards: for each step, the wait in line for its person
// before it begins, and for each person with a limit, the wait for them in all, with the cards each was drawn from, and the
// step that says the same wait when one does (its place in `steps`), so the board says it once, on the step. The frame
// runs code the builder wrote, so what it sends is read where it enters: all of it or none, every field checked, and the counts
// and the length capped. It sends numbers and ids and no words, so the words are Fenmyr's. The marks are drawn, never saved
// (canvas/waitMarks.ts). A wait that has hours in it before its role's day begins, which more people wouldn't shorten, is said
// in two lines, the wait in line leading and those hours apart, so a role that is barely busy doesn't read as a queue for them.
import type { Card } from './model.ts';

/** A wait over the runs, in hours: the middle run's, and the range 8 in 10 runs fall in. */
type WaitSpread = { middle: number; low: number; high: number };
/** A wait in two parts: the wait in line, which more people would shorten, and the hours before the role could first begin, which
 *  they wouldn't. Only for a part whose second part is worth saying. */
type WaitSplit = { line: WaitSpread; day: WaitSpread };
/** One step or person: the ids of the cards it was drawn from, its wait, and whether its person's line keeps growing; its wait
 *  split in two when that is worth saying (`split`); and for a person whose wait in all is the wait of the one step of theirs
 *  that has a mark, that step's place in `steps`. */
export type WaitPart = { cards: string[]; wait: WaitSpread; growing: boolean; split?: WaitSplit; inStep?: number };
/** The waits of one process. */
export type SimWaits = { steps: WaitPart[]; people: WaitPart[] };

/** The most steps, people and cards to a part that are read at once, and the most their JSON may be, which allows for a split
 *  adding two spreads to each part. The preview holds to the same. */
export const MAX_WAIT_STEPS = 60;
export const MAX_WAIT_PEOPLE = 30;
export const MAX_WAIT_CARDS = 12;
export const MAX_WAITS_JSON = 50_000;
const ID = 64;
// ten years, the longest a simulation runs
const MOST_HOURS = 24 * 3660;

// not model.ts's, which sits in the cycle build.ts is in; this module is read by the page's preview
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const hours = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= MOST_HOURS;
const id = (x: unknown): string | null => (typeof x === 'string' && x !== '' && x.length <= ID ? x : null);

function list<T>(x: unknown, most: number, one: (v: unknown) => T | null): T[] | null {
  if (!Array.isArray(x) || x.length > most) return null;
  const got = x.map(one);
  return got.every(v => v !== null) ? got.flatMap(v => (v === null ? [] : [v])) : null;
}

function readSpread(x: unknown): WaitSpread | null {
  if (!isRecord(x)) return null;
  const { middle, low, high } = x;
  return hours(middle) && hours(low) && hours(high) && low <= middle && middle <= high ? { middle, low, high } : null;
}

function readSplit(x: unknown): WaitSplit | null {
  if (!isRecord(x)) return null;
  const line = readSpread(x.line),
    day = readSpread(x.day);
  return line && day ? { line, day } : null;
}

function readPart(x: unknown): WaitPart | null {
  if (!isRecord(x)) return null;
  const cards = list(x.cards, MAX_WAIT_CARDS, id),
    wait = readSpread(x.wait),
    split = x.split === undefined ? undefined : readSplit(x.split),
    { inStep } = x;
  const step = inStep === undefined || (typeof inStep === 'number' && Number.isInteger(inStep) && inStep >= 0);
  if (!cards || !wait || split === null || typeof x.growing !== 'boolean' || !step) return null;
  return {
    cards,
    wait,
    growing: x.growing,
    ...(split ? { split } : {}),
    ...(typeof inStep === 'number' ? { inStep } : {}),
  };
}

export type WaitsRead = { kind: 'ok'; waits: SimWaits } | { kind: 'refused'; why: string };

const UNREADABLE = 'The preview sent waits that Fenmyr couldn’t read, so none are shown on the board.';

/** What a frame sent, read where it enters. Refused as a whole, with why in words for the preview's log, when it isn't the
 *  waits of a process, has more steps or people than the most, or is longer than `MAX_WAITS_JSON`: half of them on the board
 *  would read as all. */
export function readSimWaits(x: unknown): WaitsRead {
  if (!isRecord(x)) return { kind: 'refused', why: UNREADABLE };
  if (JSON.stringify(x).length > MAX_WAITS_JSON)
    return { kind: 'refused', why: 'Those waits are too long to show on the board, so none are.' };
  const steps = list(x.steps, MAX_WAIT_STEPS, readPart),
    people = list(x.people, MAX_WAIT_PEOPLE, readPart);
  // a step a person names is one of those sent
  if (!steps || !people || people.some(p => p.inStep !== undefined && p.inStep >= steps.length))
    return { kind: 'refused', why: UNREADABLE };
  return { kind: 'ok', waits: { steps, people } };
}

// A time as Simulate tells it: hours up to two days, days up to two weeks and weeks after that, to a tenth, and a range in
// the unit its middle reads best in, so the board and the Simulate tab say the same.
type Unit = 'hours' | 'days' | 'weeks';
const HOURS_IN: Record<Unit, number> = { hours: 1, days: 24, weeks: 168 };
const unitFor = (h: number): Unit => (h < 48 ? 'hours' : h < 336 ? 'days' : 'weeks');
const inUnit = (h: number, unit: Unit): number => {
  const n = Math.round((h / HOURS_IN[unit]) * 10) / 10;
  return h > 0 ? Math.max(0.1, n) : n;
};
const quantity = (n: number, unit: Unit): string => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`;

// a wait in line of under three minutes, which the kit calls no wait at all
const NO_LINE = 0.05;

// A spread told in the unit its middle reads best in: its range, and the middle run's figure when the range is more than one.
function said(s: WaitSpread, what = ''): { range: string; middle: string } {
  const unit = unitFor(s.middle),
    [a, b] = [inUnit(s.low, unit), inUnit(s.high, unit)];
  return {
    range: a === b ? quantity(a, unit) : `${a} to ${quantity(b, unit)}`,
    middle: a === b ? '' : `${quantity(inUnit(s.middle, unit), unit)}${what} in the middle run`,
  };
}

/** What a card says of a wait, kept short so it reads on a card at the board's zoom. The range leads, as Simulate's figures
 *  do, so a single figure isn't read as the answer. `shown` is always on the card; `more`, the middle run's wait, shows
 *  when the card is pointed at or chosen. A lane's wait, a person's in all, says so. A line that keeps growing says that
 *  first. A wait with a split leads with the wait in line and says the hours before the role's day begins on a line of its
 *  own (`day`), which comes with `more`, the middle run of the wait in line, when the card is pointed at or chosen. When there
 *  is no wait in line to speak of, those hours lead instead, and `day` is empty. */
export function waitWords(part: WaitPart, lane: boolean): { shown: string; day: string; more: string } {
  const lead = (range: string, end = lane ? ' in all' : '') => {
    const waits = `waits ${range}${end}`;
    return part.growing ? `Piles up: ${waits}` : `${waits.charAt(0).toUpperCase()}${waits.slice(1)}`;
  };
  const { split } = part;
  if (!split) {
    const all = said(part.wait);
    return { shown: lead(all.range), day: '', more: all.middle };
  }
  // the middle, as Where the time goes tells a step's average, so a wait in line it leaves out the pill leaves out too
  if (split.line.middle <= NO_LINE && !part.growing) {
    const day = said(split.day);
    return { shown: lead(day.range, ' for the day to begin'), day: '', more: day.middle };
  }
  const [line, day] = [said(split.line, ' in line'), said(split.day)];
  return { shown: lead(line.range), day: `and ${day.range} for the day to begin`, more: line.middle };
}

/** One card's mark: its words, and whether a line that keeps growing has it stand out. */
export type WaitMark = { shown: string; day: string; more: string; growing: boolean };

/** The mark for each card of `cards` that a step or person of `waits` was drawn from, by id: each on the first of its cards
 *  that is on the board. A person's goes first, since a lane's wait takes in its steps', and a card has one mark. A person
 *  whose wait is their one step's says it there, on the card a case waits at and that every lane's steps are read by, and
 *  their own card says only that their line piles up, when it does: so a lane with one step doesn't say one wait twice. */
export function waitMarks(cards: readonly Card[], waits: SimWaits): Map<string, WaitMark> {
  const on = new Set(cards.map(c => c.id)),
    marks = new Map<string, WaitMark>();
  const first = (part: WaitPart | undefined) => part?.cards.find(c => on.has(c));
  const put = (part: WaitPart, mark: WaitMark) => {
    const card = first(part);
    if (card !== undefined && !marks.has(card)) marks.set(card, mark);
  };
  for (const p of waits.people) {
    const step = first(p.inStep === undefined ? undefined : waits.steps[p.inStep]);
    if (step === undefined || step === first(p)) put(p, { ...waitWords(p, true), growing: p.growing });
    else if (p.growing) put(p, { shown: 'Piles up', day: '', more: '', growing: true });
  }
  for (const s of waits.steps) put(s, { ...waitWords(s, false), growing: s.growing });
  return marks;
}
