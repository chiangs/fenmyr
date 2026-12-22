import { expectedCases } from './arrivals.ts';
import type {
  Arrive,
  Busy,
  Capacity,
  Field,
  Hours,
  InProgress,
  Mix,
  Person,
  Said,
  Share,
  Source,
  TimeRange,
  Volume,
} from './flow.ts';

// The numbers a simulation of many cases is made from, as flow.ts says them: what parseFlow refuses of `volume`, a field's
// `mix`, a move's `share`, a person's `handles`, `meets` and `people`, who gave a step's `takes` and how far it varies, and a
// step's `work` or `allWork`, each said so that the builder can act on it. Each names the cards that said it, or has
// `"source": "request"` and none when the person gave it in the request, and one with neither is a guess. A flow with none of
// them reads exactly as it did before, with none of their keys. Pure.

type Raw = Record<string, unknown>;
type Say = (at: string, what: string) => void;
/** Reads the list of the cards a part came from, as every part's is read. */
type Cards = (o: Raw, key: string, at: string) => string[];

const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const wholeFrom = (v: unknown, least: number, most = Number.POSITIVE_INFINITY): v is number =>
  isNumber(v) && Number.isInteger(v) && v >= least && v <= most;
const round = (v: number): number => Math.round(v * 1e6) / 1e6;
const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

export const MOST_CASES = 2000;
export const MOST_WEEKS = 104;
export const MOST_EVERY = 52;
export const MOST_PEOPLE = 1000;
export const DEFAULT_WEEKS = 26;
// Shares that say how often are allowed to be a hundredth out from adding up to 1 (and a little more for the sums that
// don't come out exactly), and none of them past it.
const SLACK = 0.01 + 1e-9;
export const notOne = (sum: number): boolean => Math.abs(sum - 1) > SLACK;
export const overOne = (sum: number): boolean => sum > 1 + SLACK;

/** Who says a number a try sets: the person's own, as a control they moved is, and none of the cards that said the number it
 *  replaces, which say another. */
export const byTry = (): { cards: string[]; source: 'control' } => ({ cards: [], source: 'control' });

/** Whether somebody said a number: a card did, the person did in the words of a request, or by a control they moved. One
 *  with none of them is a guess. */
export const isSaid = (n: { cards: string[]; source?: Source }): boolean =>
  n.cards.length > 0 || n.source !== undefined;

// the `source` of a flow.json number: only `request` is written there, since a control's is the flow the controls give
export function readSource(o: Raw, at: string, say: Say): { source?: 'request' } {
  if (o.source === undefined) return {};
  if (o.source === 'request') return { source: 'request' };
  say(at, 'source must be "request", for a number the person gave in the request and no card says, or left out');
  return {};
}

/** How many cases `volume` makes in a run on average, rounded down, which is at most `MOST_CASES`; a run makes more or fewer. */
export const casesOf = (volume: Pick<Volume, 'perWeek' | 'weeks' | 'busy'>): number =>
  Math.floor(expectedCases(volume) + 1e-9);

// the busy periods of a volume's flow.json object, in order, and what is wrong with them by `say`
function readBusy(v: Raw, weeks: number, say: Say, cards: Cards): { busy?: Busy[] } | undefined {
  const { busy } = v;
  if (busy === undefined) return {};
  if (!Array.isArray(busy)) {
    say(
      'volume',
      'busy must be a list of periods, such as [{"fromWeek": 10, "toWeek": 14, "perWeek": 6}], or left out',
    );
    return undefined;
  }
  const out: Busy[] = [];
  for (const [i, b] of busy.entries()) {
    const at = `volume.busy[${i}]`;
    const { fromWeek, toWeek, perWeek } = isRecord(b) ? b : {};
    if (!isRecord(b)) say(at, 'must be an object with fromWeek, toWeek and perWeek');
    else if (!wholeFrom(fromWeek, 1, weeks))
      say(at, `fromWeek must be a whole number from 1 to ${weeks}, the volume's weeks: the first week it is busy`);
    else if (!wholeFrom(toWeek, fromWeek, MOST_WEEKS))
      say(at, `toWeek must be a whole number from fromWeek to ${MOST_WEEKS}: the last week it is busy`);
    else if (!isNumber(perWeek) || perWeek < 0)
      say(at, 'perWeek must be a number from 0: how many cases start in a week in those weeks');
    else out.push({ fromWeek, toWeek, perWeek, cards: cards(b, 'cards', at), ...readSource(b, at, say) });
  }
  if (out.length < busy.length) return undefined;
  const sorted = out.toSorted((a, b) => a.fromWeek - b.fromWeek);
  const clash = sorted.find((b, i) => i > 0 && b.fromWeek <= (sorted[i - 1]?.toWeek ?? 0));
  if (clash) {
    say('volume', `busy periods overlap at week ${clash.fromWeek}: give each week one number`);
    return undefined;
  }
  return sorted.length === 0 ? {} : { busy: sorted };
}

// when in the week a volume's flow.json object says its cases come in, and what is wrong with it by `say`
function readArrive(v: Raw, say: Say, cards: Cards): { arrive?: Arrive } | undefined {
  const { arrive: a } = v;
  if (a === undefined) return {};
  const at = 'volume.arrive';
  if (!isRecord(a) || (a.at !== 'office' && a.at !== 'always')) {
    say(
      at,
      'must be {"at": "office"} for cases that come in in the office day, or {"at": "always"} for any hour of any day',
    );
    return undefined;
  }
  return { arrive: { at: a.at, cards: cards(a, 'cards', at), ...readSource(a, at, say) } };
}

// how many cases a volume's flow.json object says are in progress as a run begins, and what is wrong with it by `say`
function readInProgress(v: Raw, say: Say, cards: Cards): { inProgress?: InProgress } | undefined {
  const { inProgress: g } = v;
  if (g === undefined) return {};
  const at = 'volume.inProgress';
  if (!isRecord(g) || !wholeFrom(g.count, 1, MOST_CASES)) {
    say(
      at,
      `must be {"count": n} with n a whole number from 1 to ${MOST_CASES}: how many are in progress as it starts`,
    );
    return undefined;
  }
  return { inProgress: { count: g.count, cards: cards(g, 'cards', at), ...readSource(g, at, say) } };
}

/** The volume of a flow.json object, left out when it has none, and what is wrong with it by `say`. */
export function readVolume(x: Raw, say: Say, cards: Cards): { volume?: Volume } {
  const v = x.volume;
  if (v === undefined) return {};
  if (!isRecord(v)) {
    say('volume', 'must be an object, or left out when nobody said how many cases come in');
    return {};
  }
  const { perWeek, weeks = DEFAULT_WEEKS, one, many } = v;
  const named = one !== undefined || many !== undefined;
  let fine = true;
  if (!isNumber(perWeek) || perWeek <= 0) {
    say('volume', 'perWeek must be a number above 0: how many cases start in a week (2.5 is fine)');
    fine = false;
  }
  if (!wholeFrom(weeks, 1, MOST_WEEKS)) {
    say(
      'volume',
      `weeks must be a whole number from 1 to ${MOST_WEEKS}: how many weeks cases keep starting (${DEFAULT_WEEKS} when left out)`,
    );
    fine = false;
  }
  if (named && !(text(one) && text(many))) {
    say(
      'volume',
      'one and many must be text, what one case and several are called ("idea" and "ideas"), or both left out',
    );
    fine = false;
  }
  if (!fine || !isNumber(perWeek) || !wholeFrom(weeks, 1)) return {};
  const busy = readBusy(v, weeks, say, cards);
  const going = readInProgress(v, say, cards);
  const arrive = readArrive(v, say, cards);
  if (busy === undefined || going === undefined || arrive === undefined) return {};
  const made = casesOf({ perWeek, weeks, ...busy }) + (going.inProgress?.count ?? 0);
  if (made > MOST_CASES) {
    say(
      'volume',
      `${weeks} weeks of ${perWeek} a week${busy.busy ? ' with its busy weeks' : ''} make ${made} cases on average, and at most ${MOST_CASES} are made: lower perWeek or weeks`,
    );
    return {};
  }
  return {
    volume: {
      perWeek,
      weeks,
      one: text(one) ? one.trim() : 'case',
      many: text(many) ? many.trim() : 'cases',
      cards: cards(v, 'cards', 'volume'),
      ...readSource(v, 'volume', say),
      ...busy,
      ...going,
      ...arrive,
    },
  };
}

/** The mix of a field's flow.json object, left out when it has none, and what is wrong with it by `say`. A choice and a yes
 *  or no take `shares` that add up to 1, money and a number take `from` and `to`, and text takes neither. */
export function readMix(field: Field, raw: Raw, at: string, say: Say, cards: Cards): { mix?: Mix } {
  const m = raw.mix;
  if (m === undefined) return {};
  if (!isRecord(m)) {
    say(at, 'mix must be an object: "shares" for a choice or a yes or no, "from" and "to" for money or a number');
    return {};
  }
  const { type, options } = field;
  if (type === 'text') {
    say(at, 'a text field has no mix, only a choice, a yes or no, money or a number do: take "mix" off');
    return {};
  }
  const about = `${at}.mix`;
  if (type === 'money' || type === 'number') {
    if (m.shares !== undefined) say(at, `mix.shares is for a choice or a yes or no: ${type} takes "from" and "to"`);
    if (!isNumber(m.from) || !isNumber(m.to))
      say(at, 'mix needs "from" and "to", the least and the most it can be, such as {"from": 20, "to": 900}');
    else if (m.from > m.to) say(at, 'mix.from is above mix.to: write the least as from and the most as to');
    else if (m.shares === undefined)
      return { mix: { from: m.from, to: m.to, cards: cards(m, 'cards', about), ...readSource(m, about, say) } };
    return {};
  }
  const values = type === 'yesno' ? ['true', 'false'] : options;
  const shares = m.shares;
  if (m.from !== undefined || m.to !== undefined)
    say(
      at,
      `mix.from and mix.to are for money and numbers: ${type === 'yesno' ? 'a yes or no' : 'a choice'} takes "shares"`,
    );
  if (!isRecord(shares)) {
    say(
      at,
      `mix needs "shares", how often each of ${values.join(', ')} comes as a number from 0 to 1 that add up to 1`,
    );
    return {};
  }
  const out: Record<string, number> = {};
  for (const [value, share] of Object.entries(shares)) {
    if (!values.includes(value))
      say(at, `mix.shares names "${value}", which is not one of its values (${values.join(', ')})`);
    else if (!isNumber(share) || share < 0 || share > 1) say(at, `mix.shares "${value}" must be a number from 0 to 1`);
    else out[value] = share;
  }
  const total = round(Object.values(out).reduce((a, b) => a + b, 0));
  if (Object.keys(out).length === Object.keys(shares).length && notOne(total))
    say(at, `mix.shares add up to ${total}, and they must add up to 1: change one so that they do`);
  return m.from === undefined && m.to === undefined && Object.keys(out).length > 0
    ? { mix: { shares: out, cards: cards(m, 'cards', about), ...readSource(m, about, say) } }
    : {};
}

/** The share of a move's flow.json object, left out when it has none, and what is wrong with it by `say`. A share is how
 *  often the move's `choice` is made, so a move with no choice has none. */
export function readShare(raw: Raw, choice: string | undefined, at: string, say: Say, cards: Cards): { share?: Share } {
  const s = raw.share;
  if (s === undefined) return {};
  if (!isRecord(s) || !isNumber(s.of) || s.of < 0 || s.of > 1) {
    say(at, 'share must be an object with "of", how often the choice is made as a number from 0 to 1 (0.35 for 35%)');
    return {};
  }
  if (choice === undefined) {
    say(at, 'share belongs to a choice: give the move a "choice", or take the "share" off');
    return {};
  }
  return { share: { of: s.of, cards: cards(s, 'cards', `${at}.share`), ...readSource(s, `${at}.share`, say) } };
}

// who gave a number of a step, `takesSaid` for its time or `workSaid` for its work, left out when nobody did
function readSaid(raw: Raw, key: 'takesSaid' | 'workSaid', at: string, say: Say, cards: Cards): Said | undefined {
  const t = raw[key];
  if (t === undefined) return undefined;
  if (isRecord(t)) return { cards: cards(t, 'cards', `${at}.${key}`), ...readSource(t, `${at}.${key}`, say) };
  const what = key === 'takesSaid' ? 'time' : 'work';
  say(at, `${key} must be an object, such as {"cards": ["n7"]}, or left out when no card or request gives the ${what}`);
  return undefined;
}

// how far a step's time varies, `takesRange`, left out when nobody said
function readRange(raw: Raw, at: string, say: Say, cards: Cards): { takesRange?: TimeRange } {
  const r = raw.takesRange;
  if (r === undefined) return {};
  if (!isRecord(r) || !isNumber(r.from) || !isNumber(r.to) || r.from <= 0 || r.to < r.from) {
    say(
      at,
      'takesRange must be an object with "from" and "to", the hours the quickest and the slowest of most visits take, from above 0 to at least from ("2 to 5 days" is {"from": 48, "to": 120}), or left out',
    );
    return {};
  }
  const about = `${at}.takesRange`;
  return { takesRange: { from: r.from, to: r.to, cards: cards(r, 'cards', about), ...readSource(r, about, say) } };
}

/** A step's time, `takes`, with who gave it, `takesSaid`, how far it varies, `takesRange`, and the part of it someone is busy
 *  for, `work`, or all of it, `allWork`, with who gave that, `workSaid`; each left out when the step has none, and what is
 *  wrong with them by `say`. A step with both has neither read. */
export function readStepTime(
  takes: Hours,
  raw: Raw,
  at: string,
  say: Say,
  cards: Cards,
): { takes: Hours; takesSaid?: Said; takesRange?: TimeRange; work?: Hours; allWork?: true; workSaid?: Said } {
  const takesSaid = readSaid(raw, 'takesSaid', at, say, cards);
  const workSaid = readSaid(raw, 'workSaid', at, say, cards);
  const { work, allWork } = raw;
  const time = { takes, ...(takesSaid ? { takesSaid } : {}), ...readRange(raw, at, say, cards) };
  if (allWork !== undefined) {
    if (allWork !== true) {
      say(at, 'allWork must be true, when all of the step is work, or left out');
      return time;
    }
    if (work !== undefined) {
      say(
        at,
        'allWork and work are both set: allWork says all of the step is work and work says how much, so keep one',
      );
      return time;
    }
    return { ...time, allWork, ...(workSaid ? { workSaid } : {}) };
  }
  if (work === undefined) {
    if (workSaid)
      say(at, 'workSaid says who gave the work, and the step has no "work": give it one, or take workSaid off');
    return time;
  }
  if (!isNumber(work) || work < 0) {
    say(at, 'work must be a number of hours from 0: how much of the step someone is busy for (0 for a wait)');
    return time;
  }
  if (work > takes) {
    say(
      at,
      `work is ${work} hours and takes is ${takes}: work is the part of takes someone is busy for, so at most takes`,
    );
    return time;
  }
  return { ...time, work, ...(workSaid ? { workSaid } : {}) };
}

/** `p` with this limit and no other, since a role has one of `handles`, `meets` and `people`, or none. */
export function withLimit(p: Person, limit: Capacity): Person {
  const { handles: _handles, meets: _meets, people: _people, ...rest } = p;
  return { ...rest, ...limit };
}

const LIMITS = ['handles', 'meets', 'people'] as const;

/** What a person can take on, `handles`, `meets` or `people`, of a flow.json object, left out when it has none, and what is
 *  wrong with it by `say`. A person has one of the three or none, and of one that gives two none is read. */
export function readCapacity(raw: Raw, at: string, say: Say, cards: Cards): Capacity {
  const given = LIMITS.filter(k => raw[k] !== undefined);
  if (given.length > 1) {
    say(
      at,
      `${given.join(' and ')} are ${given.length === 2 ? 'both' : 'all'} set: a role takes so many cases a day or a week (handles), meets now and then (meets) or has so many people (people), so keep one`,
    );
    return {};
  }
  const { handles: h, meets: m, people: n } = raw;
  if (isRecord(h)) {
    if (!wholeFrom(h.cases, 1))
      say(at, 'handles.cases must be a whole number above 0: how many cases the role begins at most');
    else if (h.per !== 'day' && h.per !== 'week') say(at, 'handles.per must be "day" or "week"');
    else
      return {
        handles: {
          cases: h.cases,
          per: h.per,
          cards: cards(h, 'cards', `${at}.handles`),
          ...readSource(h, `${at}.handles`, say),
        },
      };
  } else if (h !== undefined)
    say(at, 'handles must be an object, such as {"cases": 3, "per": "day"}, or left out when nobody said');
  if (isRecord(m)) {
    if (!wholeFrom(m.everyWeeks, 1, MOST_EVERY))
      say(at, `meets.everyWeeks must be a whole number of weeks from 1 to ${MOST_EVERY}: how often they meet`);
    else if (!wholeFrom(m.upTo, 1))
      say(at, 'meets.upTo must be a whole number above 0: how many cases they take at a meeting');
    else
      return {
        meets: {
          everyWeeks: m.everyWeeks,
          upTo: m.upTo,
          cards: cards(m, 'cards', `${at}.meets`),
          ...readSource(m, `${at}.meets`, say),
        },
      };
  } else if (m !== undefined)
    say(at, 'meets must be an object, such as {"everyWeeks": 4, "upTo": 10}, or left out when nobody said');
  if (isRecord(n)) {
    if (!wholeFrom(n.count, 1, MOST_PEOPLE))
      say(at, `people.count must be a whole number from 1 to ${MOST_PEOPLE}: how many people the role has`);
    else
      return {
        people: { count: n.count, cards: cards(n, 'cards', `${at}.people`), ...readSource(n, `${at}.people`, say) },
      };
  } else if (n !== undefined)
    say(
      at,
      'people must be an object, such as {"count": 2}, or left out when nobody said how many people the role has',
    );
  return {};
}
