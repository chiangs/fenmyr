import type { Field, Handles, Hours, Meets, Mix, Said, Share, Source, Volume } from './flow.ts';

// The numbers a simulation of many cases is made from, as flow.ts says them: what parseFlow refuses of `volume`, a field's
// `mix`, a move's `share`, a person's `handles` and `meets` and who gave a step's `takes`, each said so that the builder can
// act on it. Each names the cards that said it, or has `"source": "request"` and none when the person gave it in the
// request, and one with neither is a guess. A flow with none of them reads exactly as it did before, with none of their
// keys. Pure.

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
function readSource(o: Raw, at: string, say: Say): { source?: 'request' } {
  if (o.source === undefined) return {};
  if (o.source === 'request') return { source: 'request' };
  say(at, 'source must be "request", for a number the person gave in the request and no card says, or left out');
  return {};
}

/** How many cases have started by the end of the `weeks`th week at `perWeek` a week. A fraction carries over from week to
 *  week, so 2.5 a week is 2 cases in the first and 3 in the second. */
export const startedBy = (perWeek: number, weeks: number): number => Math.floor(perWeek * weeks + 1e-9);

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
  const made = startedBy(perWeek, weeks);
  if (made > MOST_CASES) {
    say(
      'volume',
      `${weeks} weeks of ${perWeek} a week make ${made} cases, and at most ${MOST_CASES} are made: lower perWeek or weeks`,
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

/** A step's time, `takes`, with who gave it, `takesSaid`, left out when nobody did, and what is wrong with that by `say`. */
export function readStepTime(
  takes: Hours,
  raw: Raw,
  at: string,
  say: Say,
  cards: Cards,
): { takes: Hours; takesSaid?: Said } {
  const t = raw.takesSaid;
  if (t === undefined) return { takes };
  if (!isRecord(t)) {
    say(
      at,
      'takesSaid must be an object, such as {"cards": ["n7"]}, or left out when no card or request gives the time',
    );
    return { takes };
  }
  return {
    takes,
    takesSaid: { cards: cards(t, 'cards', `${at}.takesSaid`), ...readSource(t, `${at}.takesSaid`, say) },
  };
}

/** What a person can take on, `handles` or `meets`, of a flow.json object, each left out when it has none, and what is wrong
 *  with either by `say`. A person has one or the other. */
export function readCapacity(raw: Raw, at: string, say: Say, cards: Cards): { handles?: Handles; meets?: Meets } {
  const out: { handles?: Handles; meets?: Meets } = {};
  const { handles: h, meets: m } = raw;
  if (isRecord(h)) {
    if (!wholeFrom(h.cases, 1))
      say(at, 'handles.cases must be a whole number above 0: how many cases the role begins at most');
    else if (h.per !== 'day' && h.per !== 'week') say(at, 'handles.per must be "day" or "week"');
    else
      out.handles = {
        cases: h.cases,
        per: h.per,
        cards: cards(h, 'cards', `${at}.handles`),
        ...readSource(h, `${at}.handles`, say),
      };
  } else if (h !== undefined)
    say(at, 'handles must be an object, such as {"cases": 3, "per": "day"}, or left out when nobody said');
  if (isRecord(m)) {
    if (!wholeFrom(m.everyWeeks, 1, MOST_EVERY))
      say(at, `meets.everyWeeks must be a whole number of weeks from 1 to ${MOST_EVERY}: how often they meet`);
    else if (!wholeFrom(m.upTo, 1))
      say(at, 'meets.upTo must be a whole number above 0: how many cases they take at a meeting');
    else
      out.meets = {
        everyWeeks: m.everyWeeks,
        upTo: m.upTo,
        cards: cards(m, 'cards', `${at}.meets`),
        ...readSource(m, `${at}.meets`, say),
      };
  } else if (m !== undefined)
    say(at, 'meets must be an object, such as {"everyWeeks": 4, "upTo": 10}, or left out when nobody said');
  if (h !== undefined && m !== undefined)
    say(
      at,
      'handles and meets are both set: a role either takes so many cases a day or a week or meets now and then, so take one off',
    );
  return out;
}
