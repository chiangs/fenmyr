import { hoursText } from './cond.ts';
import { same } from './diff.ts';
import type { Flow, Source } from './flow.ts';
import {
  busyText,
  handlesWords,
  inProgressText,
  meetsWords,
  mixValues,
  peopleText,
  percent,
  volumeText,
} from './numberWords.ts';
import { hasFigure, hasRate, hasShare, hasTime, numbersIn, timesIn } from './requestNumbers.ts';
import { isSaid } from './volume.ts';
import { personName, stepName } from './words.ts';

// What a change build did to the numbers of a flow (flow.ts: the volume, its busy weeks and how many are in progress as it
// starts, a step's time, its range and its work, a field's mix, a move's share, a person's handles, meets and people) that
// nothing asked for, so that a number nobody said is never passed off as said. Two things go back to what the version before
// had, or off the file when it had none:
//   - a number that changed or went while every card that said it, before and after, is as it was, unless the request
//     speaks of it: it names the person, the field or the step, or says the new figure, as a target is kept;
//   - a number that came to be or changed and has no card, when the request doesn't say its figure: a number the builder
//     made up. One the request does say is the person's own, and keeps its empty `cards` with `source: "request"`.
// A number added with cards is the build's own, as an added part is, and a part that went takes its numbers with it. A step
// always has a time, so one nobody gave is never taken off: it stays without `takesSaid`, which makes it a guess, and one
// nobody gave that changed while no card said it, and the step's own cards are as they were, goes back. A step's work is
// not needed, so one nobody gave comes off with who was said to give it, and a work of 0 too: a wait nobody said is a guess,
// as the work that is left then is. A step's range is not needed either, and one nobody gave comes off, as a mix does, so the
// step varies as a single figure does, which is a guess. Pure, over the parsed flows and the raw JSON of the file, which
// keeps the builder's own shape.

type Raw = Record<string, unknown>;
type Said = { cards: string[]; source?: Source };

/** One thing put back: `part` is `volume`, `steps`, `fields`, `moves` or `people`, `id` the part's id, and `words` what it
 *  is. */
export type Found = { part: string; id: string; kind: 'changed' | 'removed' | 'made up'; words: string };

/** The keys of each part that hold a number, as flow.json has them. */
export const NUMBER_KEYS: Record<string, string[]> = {
  steps: ['takes', 'takesSaid', 'takesRange', 'work', 'workSaid'],
  fields: ['mix'],
  moves: ['share'],
  people: ['handles', 'meets', 'people'],
};

// the keys that live in the volume, and not in a list of parts
type InVolume = 'volume' | 'busy' | 'inProgress';
type Key = InVolume | 'takes' | 'takesRange' | 'work' | 'mix' | 'share' | 'handles' | 'meets' | 'people';
const inVolume = (key: Key): key is InVolume => key === 'volume' || key === 'busy' || key === 'inProgress';
type Slot = { key: Key; id: string };
// the number of a slot as one version has it: who said it, the figures it holds (`rate` is so many a day or a week, `hours` a
// step's time or its work, which `said` doesn't hold, and `span` the ends of a step's range) and how it reads. `owners` are the cards a change of which could ask
// for it when no card said it: a step's own, for its time and its work.
type Read = {
  said: Said;
  plain: number[];
  rate?: number;
  hours?: number;
  span?: number[];
  shares: number[];
  words: string;
  owners?: string[];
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
};

// a step's time is the pair of its `takes` and its `takesSaid`, and its work the pair of its `work` and its `workSaid`
const PAIRS: Partial<Record<Key, [string, string]>> = { takes: ['takes', 'takesSaid'], work: ['work', 'workSaid'] };

const itemIn = (raw: unknown, { key, id }: Slot): unknown => {
  if (key === 'volume') return raw;
  if (key === 'busy' || key === 'inProgress') return isRecord(raw) ? raw.volume : undefined;
  return listIn(raw, LIST[key]).find(x => idOf(x) === id);
};

const rawValue = (raw: unknown, slot: Slot): unknown => {
  const item = itemIn(raw, slot);
  if (!isRecord(item)) return undefined;
  const pair = PAIRS[slot.key];
  return pair ? { [pair[0]]: item[pair[0]], [pair[1]]: item[pair[1]] } : item[slot.key];
};

// A pair with nothing to go back to goes off the file, but for a step's time, which keeps its `takes` as every step needs one,
// and loses who was said to give it.
function withPair(step: Raw, [number, said]: [string, string], value: unknown): Raw {
  const back = isRecord(value) ? value : number === 'takes' ? { takes: step.takes } : {};
  return withKey(withKey(step, number, back[number]), said, back[said]);
}

function putRaw(flow: Raw, slot: Slot, value: unknown): Raw {
  const { key } = slot;
  const volume = isRecord(flow.volume) ? flow.volume : undefined;
  // the volume, its busy weeks and how many are in progress are judged apart, so each goes back without the others
  const own = (v: Raw) => withKey(withKey(v, 'busy', volume?.busy), 'inProgress', volume?.inProgress);
  if (key === 'volume') return withKey(flow, 'volume', isRecord(value) ? own(value) : value);
  if (key === 'busy' || key === 'inProgress')
    return volume ? withKey(flow, 'volume', withKey(volume, key, value)) : flow;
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

// each way a slot reads in a flow: who said it, the figures it holds and how it is told
function read(f: Flow, { key, id }: Slot): Read | undefined {
  switch (key) {
    case 'volume': {
      if (!f.volume) return undefined;
      const { busy: _apart, inProgress: _alone, ...volume } = f.volume;
      return {
        said: volume,
        plain: [],
        rate: f.volume.perWeek,
        shares: [],
        words: `how many ${f.volume.many} come in, ${volumeText(f.volume)}`,
      };
    }
    case 'busy': {
      const { volume } = f;
      const busy = volume?.busy;
      if (!volume || !busy) return undefined;
      // the busy weeks are one number, said when each period is, and any change to one of them changes it
      const source = busy.find(b => b.source !== undefined)?.source;
      const told = busy.every(isSaid)
        ? { cards: busy.flatMap(b => b.cards), ...(source ? { source } : {}) }
        : { cards: [] };
      const said = { ...told, busy };
      return {
        said,
        plain: busy.flatMap(b => [b.fromWeek, b.toWeek, b.perWeek]),
        shares: [],
        words: `how many ${volume.many} come in, ${busy.map(b => busyText(volume, b)).join(', and ')}`,
      };
    }
    case 'inProgress': {
      const { volume } = f;
      const going = volume?.inProgress;
      return (
        volume &&
        going && {
          said: going,
          plain: [going.count],
          shares: [],
          words: `how many ${volume.many} are in progress as it starts, ${inProgressText(volume, going)}`,
        }
      );
    }
    case 'takes': {
      const step = f.steps.find(x => x.id === id);
      return (
        step && {
          said: step.takesSaid ?? { cards: [] },
          plain: [],
          hours: step.takes,
          shares: [],
          words: `how long ${step.name} takes, ${hoursText(step.takes)}`,
          owners: step.cards,
        }
      );
    }
    case 'takesRange': {
      const step = f.steps.find(x => x.id === id);
      const r = step?.takesRange;
      if (!step || !r) return undefined;
      const words = `how much ${step.name} varies, ${hoursText(r.from)} to ${hoursText(r.to)}`;
      return { said: r, plain: [], span: [r.from, r.to], shares: [], words, owners: step.cards };
    }
    case 'work': {
      const step = f.steps.find(x => x.id === id);
      if (step?.work === undefined) return undefined;
      const work = step.work === 0 ? 'none' : hoursText(step.work);
      return {
        said: step.workSaid ?? { cards: [] },
        plain: [],
        hours: step.work,
        shares: [],
        words: `how much of ${step.name} is work, ${work}`,
        owners: step.cards,
      };
    }
    case 'mix': {
      const field = f.fields.find(x => x.id === id);
      const mix = field?.mix;
      if (!field || !mix) return undefined;
      const words = `how ${field.label} varies, ${mixValues(f, field, mix)}`;
      return 'from' in mix
        ? { said: mix, plain: [mix.from, mix.to], shares: [], words }
        : { said: mix, plain: [], shares: Object.values(mix.shares), words };
    }
    case 'share': {
      const move = f.moves.find(x => x.id === id);
      const share = move?.share;
      if (!move || !share) return undefined;
      const words = `how often ${move.choice ?? 'the choice'} is made after ${stepName(f, move.from)}, ${percent(share.of)}`;
      return { said: share, plain: [], shares: [share.of], words };
    }
    case 'handles': {
      const p = f.people.find(x => x.id === id);
      return (
        p?.handles && {
          said: p.handles,
          plain: [],
          rate: p.handles.cases,
          shares: [],
          words: `what ${personName(f, id)} ${handlesWords(p.handles)}`,
        }
      );
    }
    case 'meets': {
      const p = f.people.find(x => x.id === id);
      return (
        p?.meets && {
          said: p.meets,
          plain: [p.meets.everyWeeks, p.meets.upTo],
          shares: [],
          words: `when ${personName(f, id)} ${meetsWords(p.meets)}`,
        }
      );
    }
    case 'people': {
      const p = f.people.find(x => x.id === id);
      return (
        p?.people && {
          said: p.people,
          plain: [p.people.count],
          shares: [],
          words: `how many people ${personName(f, id)} has, ${peopleText(p.people.count)}`,
        }
      );
    }
    default: {
      const unhandled: never = key;
      return unhandled;
    }
  }
}

// every slot either version has, the volume first, then each step, field, move and person in the order the flow lists them
function slotsOf(...flows: Flow[]): Slot[] {
  const slots: Slot[] = [
    { key: 'volume', id: '' },
    { key: 'busy', id: '' },
    { key: 'inProgress', id: '' },
  ];
  const add = (key: Exclude<Key, InVolume>, ids: string[]) => {
    for (const id of ids) if (!slots.some(s => s.key === key && s.id === id)) slots.push({ key, id });
  };
  for (const key of ['takes', 'takesRange', 'work'] as const)
    add(
      key,
      flows.flatMap(f => f.steps.map(x => x.id)),
    );
  add(
    'mix',
    flows.flatMap(f => f.fields.map(x => x.id)),
  );
  add(
    'share',
    flows.flatMap(f => f.moves.map(x => x.id)),
  );
  for (const key of ['handles', 'meets', 'people'] as const)
    add(
      key,
      flows.flatMap(f => f.people.map(x => x.id)),
    );
  return slots;
}

const hasItem = (f: Flow, { key, id }: Slot): boolean =>
  inVolume(key) ||
  ((key === 'takes' || key === 'takesRange' || key === 'work') && f.steps.some(x => x.id === id)) ||
  (key === 'mix' && f.fields.some(x => x.id === id)) ||
  (key === 'share' && f.moves.some(x => x.id === id)) ||
  ((key === 'handles' || key === 'meets' || key === 'people') && f.people.some(x => x.id === id));

/** What the request says of how many cases come in, in any words a person would use. */
const VOLUME_WORDS =
  /\b(volume|per week|a week|each week|weekly|come in|comes in|coming in|arrive|arrives|how many|in progress)\b/i;

/** What the request says of a step that keeps nobody busy, which is a work of 0. */
const WAIT_WORDS = /\b(waits?|waiting|waited|no work|nobody works?)\b/i;

export type Context = {
  request: string;
  /** Cards that came to be different between the two boards. */
  moved: ReadonlySet<string>;
  /** Whether the request names the step, field, move or person, as unasked.ts does for a part. */
  named: (part: 'steps' | 'fields' | 'moves' | 'people', id: string) => boolean;
};

// the figures a request says, and the lengths of time it says in hours
type Asked = { nums: number[]; times: number[] };

const asksFor = (r: Read | undefined, { nums, times }: Asked): boolean =>
  r !== undefined &&
  r.plain.every(n => hasFigure(nums, n)) &&
  (r.rate === undefined || hasRate(nums, r.rate)) &&
  (r.hours === undefined || hasTime(times, r.hours)) &&
  (r.span ?? []).every(h => hasTime(times, h)) &&
  r.shares.every(n => hasShare(nums, n));

/** What of the numbers in `now` the build left that nothing asked for, with `raw` (the file as it was written, parsed) as it
 *  is with each put back. `was` is the flow of the version before, none for a first build, and `rawWas` its file. */
export function numbersUnasked(
  was: Flow | undefined,
  now: Flow,
  rawWas: unknown,
  raw: Raw,
  c: Context,
): { parts: Found[]; flow: Raw } {
  const asked = { nums: numbersIn(c.request), times: timesIn(c.request) };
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
      asksFor(has, asked) ||
      (slot.key === 'work' && has?.hours === 0 && WAIT_WORDS.test(c.request) && c.named('steps', slot.id));
    const spoken =
      says ||
      (inVolume(slot.key)
        ? VOLUME_WORDS.test(c.request) ||
          [was?.volume, now.volume].some(v =>
            [v?.one, v?.many].some(n => n && n.length > 2 && c.request.toLowerCase().includes(n.toLowerCase())),
          )
        : part !== undefined && c.named(part, slot.id));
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
