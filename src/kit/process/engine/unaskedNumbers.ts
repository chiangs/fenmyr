import { same } from './diff.ts';
import type { Flow, Source } from './flow.ts';
import { handlesWords, meetsWords, mixValues, percent, volumeText } from './numberWords.ts';
import { hasFigure, hasRate, hasShare, numbersIn } from './requestNumbers.ts';
import { personName, stepName } from './words.ts';

// What a change build did to the numbers of a flow (flow.ts: the volume, a field's mix, a move's share, a person's handles
// and meets) that nothing asked for, so that a number nobody said is never passed off as said. Two things go back to what
// the version before had, or off the file when it had none:
//   - a number that changed or went while every card that said it, before and after, is as it was, unless the request
//     speaks of it: it names the person, the field or the step, or says the new figure, as a target is kept;
//   - a number that came to be or changed and has no card, when the request doesn't say its figure: a number the builder
//     made up. One the request does say is the person's own, and keeps its empty `cards` with `source: "request"`.
// A number added with cards is the build's own, as an added part is, and a part that went takes its numbers with it. Pure,
// over the parsed flows and the raw JSON of the file, which keeps the builder's own shape.

type Raw = Record<string, unknown>;
type Said = { cards: string[]; source?: Source };

/** One thing put back: `part` is `volume`, `fields`, `moves` or `people`, `id` the part's id, and `words` what it is. */
export type Found = { part: string; id: string; kind: 'changed' | 'removed' | 'made up'; words: string };

/** The keys of each part that hold a number, as flow.json has them. */
export const NUMBER_KEYS: Record<string, string[]> = {
  fields: ['mix'],
  moves: ['share'],
  people: ['handles', 'meets'],
};

type Key = 'volume' | 'mix' | 'share' | 'handles' | 'meets';
type Slot = { key: Key; id: string };
// the number of a slot as one version has it: who said it, the figures it holds (`rate` is so many a day or a week) and how it reads
type Read = { said: Said; plain: number[]; rate?: number; shares: number[]; words: string };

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
const LIST: Record<Exclude<Key, 'volume'>, 'fields' | 'moves' | 'people'> = {
  mix: 'fields',
  share: 'moves',
  handles: 'people',
  meets: 'people',
};

const itemIn = (raw: unknown, slot: Slot): unknown =>
  slot.key === 'volume' ? raw : listIn(raw, LIST[slot.key]).find(x => idOf(x) === slot.id);

const rawValue = (raw: unknown, slot: Slot): unknown => {
  const item = itemIn(raw, slot);
  return isRecord(item) ? item[slot.key] : undefined;
};

function putRaw(flow: Raw, slot: Slot, value: unknown): Raw {
  if (slot.key === 'volume') return withKey(flow, 'volume', value);
  const list = LIST[slot.key];
  return {
    ...flow,
    [list]: listIn(flow, list).map(x => (idOf(x) === slot.id && isRecord(x) ? withKey(x, slot.key, value) : x)),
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
    case 'volume':
      return (
        f.volume && {
          said: f.volume,
          plain: [],
          rate: f.volume.perWeek,
          shares: [],
          words: `how many ${f.volume.many} come in, ${volumeText(f.volume)}`,
        }
      );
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
    default: {
      const unhandled: never = key;
      return unhandled;
    }
  }
}

// every slot either version has, the volume first, then each field, move and person in the order the flow lists them
function slotsOf(...flows: Flow[]): Slot[] {
  const slots: Slot[] = [{ key: 'volume', id: '' }];
  const add = (key: Exclude<Key, 'volume'>, ids: string[]) => {
    for (const id of ids) if (!slots.some(s => s.key === key && s.id === id)) slots.push({ key, id });
  };
  add(
    'mix',
    flows.flatMap(f => f.fields.map(x => x.id)),
  );
  add(
    'share',
    flows.flatMap(f => f.moves.map(x => x.id)),
  );
  for (const key of ['handles', 'meets'] as const)
    add(
      key,
      flows.flatMap(f => f.people.map(x => x.id)),
    );
  return slots;
}

const hasItem = (f: Flow, { key, id }: Slot): boolean =>
  key === 'volume' ||
  (key === 'mix' && f.fields.some(x => x.id === id)) ||
  (key === 'share' && f.moves.some(x => x.id === id)) ||
  ((key === 'handles' || key === 'meets') && f.people.some(x => x.id === id));

/** What the request says of how many cases come in, in any words a person would use. */
const VOLUME_WORDS =
  /\b(volume|per week|a week|each week|weekly|come in|comes in|coming in|arrive|arrives|how many)\b/i;

export type Context = {
  request: string;
  /** Cards that came to be different between the two boards. */
  moved: ReadonlySet<string>;
  /** Whether the request names the field, move or person, as unasked.ts does for a part. */
  named: (part: 'fields' | 'moves' | 'people', id: string) => boolean;
};

const asksFor = (r: Read | undefined, nums: number[]): boolean =>
  r !== undefined &&
  r.plain.every(n => hasFigure(nums, n)) &&
  (r.rate === undefined || hasRate(nums, r.rate)) &&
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
  const nums = numbersIn(c.request);
  const parts: Found[] = [];
  let flow = raw;
  for (const slot of slotsOf(...(was ? [was, now] : [now]))) {
    // a part that went takes its numbers with it, and the part's own check puts it back with them
    if (!hasItem(now, slot)) continue;
    const [has, had] = [read(now, slot), was && hasItem(was, slot) ? read(was, slot) : undefined];
    if (same(has?.said, had?.said)) continue;
    const cards = [...(had?.said.cards ?? []), ...(has?.said.cards ?? [])];
    const part = slot.key === 'volume' ? undefined : LIST[slot.key];
    const spoken =
      asksFor(has, nums) ||
      (slot.key === 'volume'
        ? VOLUME_WORDS.test(c.request) ||
          [was?.volume, now.volume].some(v =>
            [v?.one, v?.many].some(n => n && n.length > 2 && c.request.toLowerCase().includes(n.toLowerCase())),
          )
        : part !== undefined && c.named(part, slot.id));
    // went, or changed, with no card that said it any different: nobody asked
    const unmoved = had !== undefined && cards.length > 0 && cards.every(card => !c.moved.has(card)) && !spoken;
    // came to be or changed with no card and no word of the request behind it
    const madeUp = has !== undefined && has.said.cards.length === 0 && !asksFor(has, nums);
    if (!unmoved && !madeUp) continue;
    const back = had === undefined ? undefined : rawValue(rawWas, slot);
    flow = putRaw(flow, slot, back);
    const kind = unmoved ? (has === undefined ? 'removed' : 'changed') : 'made up';
    const lead = kind === 'made up' ? 'a number no card or request gave: ' : '';
    const words = kind === 'made up' ? has?.words : had?.words;
    parts.push({ part: part ?? 'volume', id: slot.id, kind, words: `${lead}${words ?? ''}` });
  }
  return { parts, flow };
}
