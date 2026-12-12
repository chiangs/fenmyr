import { hoursText } from './cond.ts';
import type { Actual, Flow, Hours, Target } from './flow.ts';

// What a person said of the whole process's time, the flow's `target` and `actual` (see flow.ts): what parseFlow refuses of
// them, each said so that the builder can act on it, how a control sets them, and the words that say them. The engine never
// runs a case by either, so nothing else here is about running one. Pure.

type Raw = Record<string, unknown>;
const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

export type HowLong = { target?: Target; actual?: Actual };

const above = (v: unknown): v is Hours => typeof v === 'number' && Number.isFinite(v) && v > 0;
const NEEDS = 'must be a number of hours above 0 (7 days is 168 hours)';

/** The target and the actual of a flow.json object, each left out when it has none, and what is wrong with either by `say`.
 *  `cards` reads the list of the cards a part came from, as every part's is read. An `actual` with only `from` or only `to`
 *  has that number at both ends. */
export function readHowLong(
  x: Raw,
  say: (at: string, what: string) => void,
  cards: (o: Raw, key: string, at: string) => string[],
): HowLong {
  const out: HowLong = {};
  const target = x.target;
  if (isRecord(target)) {
    if (above(target.hours)) out.target = { hours: target.hours, cards: cards(target, 'cards', 'target') };
    else say('target', `hours ${NEEDS}: the most a case should take from start to end`);
  } else if (target !== undefined) say('target', 'must be an object, or left out when nobody said how long it takes');
  const actual = x.actual;
  if (isRecord(actual)) {
    const from = actual.from ?? actual.to,
      to = actual.to ?? actual.from;
    if (!above(from) || !above(to))
      say('actual', `from and to ${NEEDS}; give one of them alone when people gave one number`);
    else if (from > to) say('actual', 'from is above to: write the shorter time as from and the longer as to');
    else out.actual = { from, to, cards: cards(actual, 'cards', 'actual') };
  } else if (actual !== undefined) say('actual', 'must be an object, or left out when nobody said how long it takes');
  return out;
}

const without = (flow: Flow, key: 'target' | 'actual'): Flow => {
  const { [key]: _gone, ...rest } = flow;
  return rest;
};

/** `flow` with the control `own` (`target.hours`, `actual.from` or `actual.to`, as written after `flow.`) set to `v`, or why
 *  it can't. A number above 0 sets it, where the flow has none too (a target or an actual a control makes names no card, and
 *  an actual set at one end has the same number at the other); null or 0 takes it away; an end that passes the other takes it
 *  along. `was` is the flow before any control, so a control still at the value the flow has changes nothing, and one the
 *  person moved isn't undone by one they didn't, whichever of them is listed first. */
export function withHowLong(flow: Flow, was: Flow, own: string, v: unknown): Flow | string {
  if (own !== 'target.hours' && own !== 'actual.from' && own !== 'actual.to')
    return `names nothing a control can change (${own})`;
  const taken = v === null || v === 0;
  if (!taken && !above(v)) return 'needs a number of hours above 0, or null to take it away';
  const [key, end] = own.split('.');
  if (key === 'target')
    return taken ? without(flow, 'target') : { ...flow, target: { hours: v, cards: flow.target?.cards ?? [] } };
  if (taken) return without(flow, 'actual');
  if (end === 'from' ? was.actual?.from === v : was.actual?.to === v) return flow;
  const { from, to, cards } = flow.actual ?? { from: v, to: v, cards: [] };
  return {
    ...flow,
    actual: end === 'from' ? { from: v, to: Math.max(to, v), cards } : { from: Math.min(from, v), to: v, cards },
  };
}

// "14 to 21 days": two times in one unit say it once, and others each in full
export function rangeText(from: Hours, to: Hours): string {
  const [a, b] = [hoursText(from), hoursText(to)];
  if (a === b) return a;
  const [n = '', unitA, ...moreA] = a.split(' '),
    [, unitB, ...moreB] = b.split(' ');
  const alike = moreA.length === 0 && moreB.length === 0 && unitA?.replace(/s$/, '') === unitB?.replace(/s$/, '');
  return `${alike ? n : a} to ${b}`;
}

/** How a target reads in the spec and in the comparison: "7 days". */
export const targetText = (t: Target): string => hoursText(t.hours);
/** How an actual reads there: "14 to 21 days", or "14 days" when people gave one number. */
export const actualText = (a: Actual): string => rangeText(a.from, a.to);
