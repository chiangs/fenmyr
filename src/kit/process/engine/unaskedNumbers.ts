import { workUnits } from './clock.ts';
import { same } from './diff.ts';
import type { Flow } from './flow.ts';
import { hasItem, type InVolume, inVolume, type Key, type Read, read, type Slot, slotsOf } from './numberSlots.ts';
import { clockHoursIn, hasFigure, hasHour, hasRate, hasShare, hasTime, numbersIn, timesIn } from './requestNumbers.ts';

// What a change build did to the numbers of a flow (flow.ts: the volume, its busy weeks, how many are in progress as it
// starts and when its cases come in, a step's time, its range and its work, a field's mix, a move's share, a person's
// handles, meets, people and hours) that nothing asked for, so that a number nobody said is never passed off as said. Two
// things go back to what the version before had, or off the file when it had none:
//   - a number that changed or went while every card that said it, before and after, is as it was, unless the request
//     speaks of it: it names the person, the field or the step, or says the new figure, as a target is kept;
//   - a number that came to be or changed and has no card, when the request doesn't say its figure: a number the builder
//     made up. One the request does say is the person's own, and keeps its empty `cards` with `source: "request"`.
// A number added with cards is the build's own, as an added part is, and a part that went takes its numbers with it. A step
// always has a time, so one nobody gave is never taken off: it stays without `takesSaid`, which makes it a guess, and one
// nobody gave that changed while no card said it, and the step's own cards are as they were, goes back. A step's work is
// not needed, so one nobody gave comes off with who was said to give it, and a work of 0 too: a wait nobody said is a guess,
// as the work that is left then is. So does an `allWork` nobody gave, which the request gives only by naming the step and
// saying that all of it is work. A step's range is not needed either, and one nobody gave comes off, as a mix does, so the
// step varies as a single figure does, which is a guess. Pure, over the parsed flows and the raw JSON of the file, which
// keeps the builder's own shape.

type Raw = Record<string, unknown>;

/** One thing put back: `part` is `volume`, `steps`, `fields`, `moves` or `people`, `id` the part's id, and `words` what it
 *  is. */
export type Found = { part: string; id: string; kind: 'changed' | 'removed' | 'made up'; words: string };

/** The keys of each part that hold a number, as flow.json has them. */
export const NUMBER_KEYS: Record<string, string[]> = {
  steps: ['takes', 'takesSaid', 'takesRange', 'work', 'allWork', 'workSaid'],
  fields: ['mix'],
  moves: ['share'],
  people: ['handles', 'meets', 'people', 'hours'],
};

const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const idOf = (x: unknown) => (isRecord(x) && typeof x.id === 'string' ? x.id : undefined);
const listIn = (x: unknown, key: string): unknown[] => (isRecord(x) && Array.isArray(x[key]) ? x[key] : []);

/** `o` with `key` set to `value`, left where it is when it has it, and taken off when `value` is undefined. */
function withKey(o: Raw, key: string, value: unknown): Raw {
  if (value === undefined) return Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
  if (!(key in o)) return { ...o, [key]: value };
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === key ? value : v]));
}

// where a slot lives in flow.json, and the part it is of
const LIST: Record<Exclude<Key, InVolume>, 'steps' | 'fields' | 'moves' | 'people'> = {
  takes: 'steps',
  takesRange: 'steps',
  work: 'steps',
  mix: 'fields',
  share: 'moves',
  handles: 'people',
  meets: 'people',
  people: 'people',
  hours: 'people',
};

// a step's time is the pair of its `takes` and its `takesSaid`, and how much of it is work the keys of its `work` or its
// `allWork`, one of them or neither, and its `workSaid`
const PAIRS: Partial<Record<Key, string[]>> = { takes: ['takes', 'takesSaid'], work: ['work', 'allWork', 'workSaid'] };

const itemIn = (raw: unknown, { key, id }: Slot): unknown => {
  if (key === 'volume') return raw;
  if (inVolume(key)) return isRecord(raw) ? raw.volume : undefined;
  return listIn(raw, LIST[key]).find(x => idOf(x) === id);
};

const rawValue = (raw: unknown, slot: Slot): unknown => {
  const item = itemIn(raw, slot);
  if (!isRecord(item)) return undefined;
  const pair = PAIRS[slot.key];
  return pair ? Object.fromEntries(pair.map(key => [key, item[key]])) : item[slot.key];
};

// A pair with nothing to go back to goes off the file, but for a step's time, which keeps its `takes` as every step needs one,
// and loses who was said to give it.
function withPair(step: Raw, keys: string[], value: unknown): Raw {
  const back = isRecord(value) ? value : keys[0] === 'takes' ? { takes: step.takes } : {};
  return keys.reduce((o, key) => withKey(o, key, back[key]), step);
}

function putRaw(flow: Raw, slot: Slot, value: unknown): Raw {
  const { key } = slot;
  const volume = isRecord(flow.volume) ? flow.volume : undefined;
  // the volume, its busy weeks, how many are in progress and when cases come in are judged apart, so each goes back without
  // the others
  const own = (v: Raw) => ['busy', 'inProgress', 'arrive'].reduce((o, apart) => withKey(o, apart, volume?.[apart]), v);
  if (key === 'volume') return withKey(flow, 'volume', isRecord(value) ? own(value) : value);
  if (inVolume(key)) return volume ? withKey(flow, 'volume', withKey(volume, key, value)) : flow;
  const list = LIST[key];
  const pair = PAIRS[key];
  const put = (x: Raw) => (pair ? withPair(x, pair, value) : withKey(x, key, value));
  return {
    ...flow,
    [list]: listIn(flow, list).map(x => (idOf(x) === slot.id && isRecord(x) ? put(x) : x)),
  };
}

/** `items` of the part with the numbers of the ones named in `ids` as `now` has them, which are the keys of `NUMBER_KEYS`:
 *  a part that goes back keeps the numbers it has now, which are judged on their own. */
export function keepNumbers(part: string, items: unknown[], now: unknown[], ids: ReadonlySet<string>): unknown[] {
  const keys = NUMBER_KEYS[part] ?? [];
  const have = new Map(now.map(x => [idOf(x), x]));
  return items.map(x => {
    const there = have.get(idOf(x));
    if (!isRecord(x) || !isRecord(there) || !ids.has(idOf(x) ?? '')) return x;
    return keys.reduce((o, key) => withKey(o, key, there[key]), x);
  });
}

/** What the request says of how many cases come in, in any words a person would use. */
const VOLUME_WORDS =
  /\b(volume|per week|a week|each week|weekly|come in|comes in|coming in|arrive|arrives|how many|in progress)\b/i;

/** What the request says of cases coming in at any hour of any day, and of their coming in in the office day: neither holds a
 *  figure, so it is the words that say which. */
const ANYTIME_WORDS =
  /\b(round the clock|around the clock|24\/7|24 hours|any hours?|all hours|any time|overnight|nights?|weekends?|7 days|seven days)\b/i;
const OFFICE_WORDS =
  /\b(office (hours?|day)|working (hours?|days?)|business (hours?|days?)|weekdays?|monday (to|through|-) friday|mon-fri|nine to five|9 ?(to|-) ?5)\b/i;

/** What the request says of a step that keeps nobody busy, which is a work of 0. */
const WAIT_WORDS = /\b(waits?|waiting|waited|no work|nobody works?)\b/i;

// a length of time or the work in it, as "time", "two days" or "working hours"
const SPAN = String.raw`(\w+ )?(time|days?|hours?|work)`;
/** What the request says of a step that is all work, which is an `allWork`: all of it, all work, all of its or their time, and
 *  the whole or entire time or days, and not "all of the cards" or "the whole board", which say nothing of the step's time. */
const ALL_WORDS = new RegExp(
  String.raw`\b(all of it|all work|all (of )?(its|their|the) ${SPAN}|(whole|entire) (${SPAN}|step)|throughout|start to (end|finish))\b`,
  'i',
);

export type Context = {
  request: string;
  /** Cards that came to be different between the two boards. */
  moved: ReadonlySet<string>;
  /** Whether the request names the step, field, move or person, as unasked.ts does for a part. */
  named: (part: 'steps' | 'fields' | 'moves' | 'people', id: string) => boolean;
};

// the figures a request says, the lengths of time it says in hours and the hours of the day it says
type Asked = { nums: number[]; times: number[]; clocks: number[] };

const asksFor = (r: Read | undefined, { nums, times, clocks }: Asked): boolean =>
  r !== undefined &&
  r.plain.every(n => hasFigure(nums, n)) &&
  (r.rate === undefined || hasRate(nums, r.rate)) &&
  (r.hours === undefined || hasTime(times, r.hours)) &&
  (r.span ?? []).every(h => hasTime(times, h)) &&
  (r.day ?? []).every(h => hasHour(clocks, h)) &&
  r.shares.every(n => hasShare(nums, n));

// whether the request says when cases come in the way `r` has it, or at all
const arriveSaid = (r: Read | undefined, request: string): boolean =>
  r?.arrive !== undefined && (r.arrive === 'always' ? ANYTIME_WORDS : OFFICE_WORDS).test(request);
const arriveSpoken = (request: string): boolean => ANYTIME_WORDS.test(request) || OFFICE_WORDS.test(request);

// whether the request speaks of the number in a slot, by any figure or none: the words for how many or when come in, or what
// a case is called, for the volume's numbers, and the part named for the others
function speaksOf(slot: Slot, c: Context, flows: (Flow | undefined)[]): boolean {
  if (slot.key === 'arrive') return arriveSpoken(c.request);
  if (!inVolume(slot.key)) {
    const part = LIST[slot.key];
    return c.named(part, slot.id);
  }
  const call = (n: string | undefined) =>
    n !== undefined && n.length > 2 && c.request.toLowerCase().includes(n.toLowerCase());
  return VOLUME_WORDS.test(c.request) || flows.some(f => call(f?.volume?.one) || call(f?.volume?.many));
}

/** What of the numbers in `now` the build left that nothing asked for, with `raw` (the file as it was written, parsed) as it
 *  is with each put back. `was` is the flow of the version before, none for a first build, and `rawWas` its file. */
export function numbersUnasked(
  was: Flow | undefined,
  now: Flow,
  rawWas: unknown,
  raw: Raw,
  c: Context,
): { parts: Found[]; flow: Raw } {
  const asked = { nums: numbersIn(c.request), times: timesIn(c.request), clocks: clockHoursIn(c.request) };
  // a step's work is told in its role's working days: "2 days of work" is 16 hours for someone who works 09:00 to 17:00
  const askedOf = (slot: Slot): Asked =>
    slot.key === 'work' ? { ...asked, times: timesIn(c.request, workUnits(now, slot.id)) } : asked;
  const parts: Found[] = [];
  let flow = raw;
  for (const slot of slotsOf(...(was ? [was, now] : [now]))) {
    // a part that went takes its numbers with it, and the part's own check puts it back with them
    if (!hasItem(now, slot)) continue;
    const [has, had] = [read(now, slot), was && hasItem(was, slot) ? read(was, slot) : undefined];
    if (same(has?.said, had?.said) && has?.hours === had?.hours) continue;
    // a step's time that keeps its figure and gains the cards that say it, as the first build on a kit that has `takesSaid`
    // gives one, changes no figure
    if (slot.key === 'takes' && has?.hours === had?.hours && (has?.said.cards.length ?? 0) > 0) continue;
    const said = [...(had?.said.cards ?? []), ...(has?.said.cards ?? [])];
    const cards = said.length > 0 ? said : [...(had?.owners ?? []), ...(has?.owners ?? [])];
    const part = inVolume(slot.key) ? undefined : LIST[slot.key];
    // a work of 0 is said as a wait, of the step the request names
    const says =
      (slot.key === 'arrive' && arriveSaid(has, c.request)) ||
      (slot.key !== 'arrive' && has?.all !== true && asksFor(has, askedOf(slot))) ||
      (slot.key === 'work' && has?.hours === 0 && WAIT_WORDS.test(c.request) && c.named('steps', slot.id)) ||
      (slot.key === 'work' && has?.all === true && ALL_WORDS.test(c.request) && c.named('steps', slot.id));
    const spoken = says || speaksOf(slot, c, [was, now]);
    // went, or changed, with no card that said it any different: nobody asked
    const unmoved = had !== undefined && cards.length > 0 && cards.every(card => !c.moved.has(card)) && !spoken;
    // came to be or changed with no card and no word of the request behind it
    const madeUp = has !== undefined && has.said.cards.length === 0 && !says;
    if (!unmoved && !madeUp) continue;
    // a step's time nobody gave keeps the build's figure, as a guess, unless nothing asked it to change
    const kept = slot.key === 'takes' && !unmoved;
    const back = had === undefined || kept ? undefined : rawValue(rawWas, slot);
    const put = putRaw(flow, slot, back);
    // a step's time nobody gave, and nobody was said to, has nothing to take off
    if (same(put, flow)) continue;
    flow = put;
    const kind = unmoved ? (has === undefined ? 'removed' : 'changed') : 'made up';
    const lead = kind === 'made up' ? 'a number no card or request gave: ' : '';
    const words = kind === 'made up' ? has?.words : had?.words;
    const end = kept ? ', which is now a guess' : '';
    parts.push({ part: part ?? 'volume', id: slot.id, kind, words: `${lead}${words ?? ''}${end}` });
  }
  return { parts, flow };
}
