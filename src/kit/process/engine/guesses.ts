import { type Assumption, assumptions, keyOf } from './assumptions.ts';
import type { Flow, Step, Volume } from './flow.ts';
import { withNumber } from './numberControls.ts';
import type { SimResult } from './simulate.ts';
import { rangeAt, ratioOf, sigmaOf, widened } from './timeRange.ts';
import { casesOf, MOST_CASES, withLimit } from './volume.ts';

// The guesses a simulation rests on, each with the flow as it is when the guess is lower and when it is higher, to see
// which ones the result depends on. A share is tried at half and at one and a half times, kept within 0 and 1, a number
// of cases (how many in progress as a run begins whole, at least 1), a step's time and its work at half and at double
// (work no more than the step's time; a step's range moves with its time; the work of a step with none said is all of
// its time, tried at half only, by holding its person for half of it with the step's time as it was, since written as
// work it would end the step later), how far a step's time varies narrower and wider (the slowest of 8 in 10 visits
// over the quickest at its square root and at its square, so half and twice each of its σs, below the usual time and
// above it, which keeps a skewed range skewed), and how many people a role has at half, at least 1, and double. The
// hours people work are tried an hour shorter and an hour longer at each end of the day, at least 2 hours and within
// the day, all of those the guess is for at once. Someone with no limit is tried with one, lower only: what they could
// take on in the busiest week the runs show (busiestWeeks), so that it asks whether a limit they would only just keep
// up with moves the result. A way that would change nothing, or that the flow can't take, is left out. The shares at
// its step follow a share as they do for a control (numberControls.ts), and the flow it is given is changed in the
// numbers and nowhere else, so the same cases are made. A guess about how a field varies has no number to try. Pure.

/** One way of trying a guess: the flow with it set to `value`, a share from 0 to 1, a number of cases or of hours, or for how
 *  far a step's time varies, the slowest of 8 in 10 visits over the quickest. */
export type Side = { flow: Flow; value: number };

/** A guess and what is tried of it. `key` is the key of the row that shows it. */
export type Tryable = { key: string; guess: Assumption; lower?: Side; higher?: Side };

const round = (v: number): number => Math.round(v * 1e6) / 1e6;

const sides = (from: number, lower: number, higher: number, make: (to: number) => Flow | undefined) => {
  const side = (to: number): Side | undefined => {
    const flow = to === from ? undefined : make(to);
    return flow && { flow, value: to };
  };
  const [low, high] = [side(lower), side(higher)];
  return { ...(low ? { lower: low } : {}), ...(high ? { higher: high } : {}) };
};

const withPerson = (flow: Flow, id: string, change: (p: Flow['people'][number]) => Flow['people'][number]): Flow => ({
  ...flow,
  people: flow.people.map(p => (p.id === id ? change(p) : p)),
});

// the step taking `to` usually, with its range moved in proportion, so that its visits are drawn as before at that scale and
// the ends a card gave aren't left on one side of its time
function withTakes(step: Step, to: number): Step {
  const r = step.takesRange;
  const k = to / step.takes;
  return {
    ...step,
    takes: to,
    ...(r && step.takes > 0 ? { takesRange: { ...r, from: r.from * k, to: r.to * k } } : {}),
  };
}

const WEEK = 168;

// the flow with its volume changed, when that makes at least one case on average and no more than are ever made
function withVolume(flow: Flow, change: (v: Volume) => Volume): Flow | undefined {
  const volume = flow.volume && change(flow.volume);
  if (!volume) return undefined;
  const made = casesOf(volume);
  return made >= 1 && made <= MOST_CASES ? { ...flow, volume } : undefined;
}

/** For each person with no limit, the most times in one week that cases reached a step of theirs in `results`, counting each
 *  visit in the week its case started, at least 1. Someone no case reached has none. */
export function busiestWeeks(flow: Flow, results: readonly SimResult[]): Map<string, number> {
  const free = new Set(flow.people.filter(p => !p.handles && !p.meets && !p.people).map(p => p.id));
  const by = new Map(flow.steps.flatMap(s => (free.has(s.by) ? [[s.id, s.by] as const] : [])));
  const most = new Map<string, number>();
  for (const result of results) {
    const counts = new Map<string, number>();
    for (const c of result.cases)
      for (const step of c.path) {
        const person = by.get(step);
        if (person === undefined) continue;
        const key = `${person}\n${Math.floor(c.start / WEEK)}`;
        const n = (counts.get(key) ?? 0) + 1;
        counts.set(key, n);
        most.set(person, Math.max(most.get(person) ?? 0, n));
      }
  }
  return most;
}

function tryOne(flow: Flow, a: Assumption, busiest: ReadonlyMap<string, number>): Pick<Tryable, 'lower' | 'higher'> {
  switch (a.kind) {
    case 'volume': {
      const { perWeek } = a.value;
      const make = (to: number): Flow | undefined => withVolume(flow, v => ({ ...v, perWeek: to }));
      return sides(perWeek, round(perWeek / 2), perWeek * 2, make);
    }
    case 'busy': {
      const { fromWeek, perWeek } = a.value;
      const make = (to: number): Flow | undefined =>
        withVolume(flow, v => ({
          ...v,
          busy: (v.busy ?? []).map(b => (b.fromWeek === fromWeek ? { ...b, perWeek: to } : b)),
        }));
      return sides(perWeek, round(perWeek / 2), perWeek * 2, make);
    }
    case 'inProgress': {
      const { count } = a.value;
      const make = (to: number): Flow | undefined =>
        withVolume(flow, v => ({ ...v, inProgress: { ...a.value, count: to } }));
      return sides(count, Math.max(1, Math.round(count / 2)), count * 2, make);
    }
    case 'takes': {
      const make = (to: number): Flow => ({
        ...flow,
        steps: flow.steps.map(s => (s.id === a.id ? withTakes(s, to) : s)),
      });
      return sides(a.value, round(a.value / 2), a.value * 2, make);
    }
    case 'spread': {
      const make = (to: number): Flow => ({
        ...flow,
        steps: flow.steps.map(s =>
          s.id === a.id ? { ...s, takesRange: { ...rangeAt(s.takes, widened(sigmaOf(s), to)), cards: [] } } : s,
        ),
      });
      const step = flow.steps.find(s => s.id === a.id);
      const ratio = step ? ratioOf(sigmaOf(step)) : 1;
      return ratio > 1 ? sides(ratio, round(Math.sqrt(ratio)), round(ratio ** 2), make) : {};
    }
    case 'work': {
      // work is done in its person's hours, so it can make a step end later, whoever does it (clock.ts)
      const step = flow.steps.find(s => s.id === a.id);
      const takes = step?.takes ?? a.value;
      const make = (to: number): Flow => ({
        ...flow,
        steps: flow.steps.map(s => (s.id === a.id ? { ...s, work: to } : s)),
      });
      // all of a step's time holds its person on the clock while it runs, so the less it is tried at holds them for half of it
      // and leaves when the step ends as it was; writing work instead would hold them in their hours and could end it later
      if (a.whole)
        return sides(a.value, round(a.value / 2), a.value, () => ({
          ...flow,
          steps: flow.steps.map(s => (s.id === a.id ? { ...s, hold: 0.5 } : s)),
        }));
      return sides(a.value, round(a.value / 2), Math.min(takes, a.value * 2), make);
    }
    case 'choice': {
      const move = flow.moves.find(m => m.from === a.id && m.choice === a.choice);
      const make = (to: number): Flow | undefined => {
        const got = move && withNumber(flow, flow, ['moves', move.id, 'share'], to);
        return typeof got === 'object' ? got : undefined;
      };
      return sides(a.value, round(a.value / 2), round(Math.min(1, a.value * 1.5)), make);
    }
    case 'handles': {
      const { cases, per } = a.value;
      const make = (to: number): Flow | undefined =>
        to > 0 ? withPerson(flow, a.id, p => withLimit(p, { handles: { ...a.value, cases: to, per } })) : undefined;
      return sides(cases, round(cases / 2), cases * 2, make);
    }
    case 'meets': {
      const { upTo } = a.value;
      const make = (to: number): Flow | undefined =>
        withPerson(flow, a.id, p => withLimit(p, { meets: { ...a.value, upTo: to } }));
      return sides(upTo, Math.max(1, Math.round(upTo / 2)), upTo * 2, make);
    }
    case 'people': {
      const { count } = a.value;
      const make = (to: number): Flow =>
        withPerson(flow, a.id, p => withLimit(p, { people: { ...a.value, count: to } }));
      return sides(count, Math.max(1, Math.round(count / 2)), count * 2, make);
    }
    case 'nolimit': {
      const cases = busiest.get(a.id);
      if (cases === undefined) return {};
      return {
        lower: {
          flow: withPerson(flow, a.id, p => withLimit(p, { handles: { cases, per: 'week', cards: [] } })),
          value: cases,
        },
      };
    }
    case 'hours': {
      const { from, to } = a.value;
      const day = to - from;
      // as much longer or shorter at each end, kept within the day
      const make = (hours: number): Flow => {
        const start = Math.min(24 - hours, Math.max(0, from - (hours - day) / 2));
        const set = { from: start, to: start + hours, cards: [] };
        return { ...flow, people: flow.people.map(p => (a.people.includes(p.id) ? { ...p, hours: set } : p)) };
      };
      return sides(day, Math.max(2, day - 2), Math.min(24, day + 2), make);
    }
    case 'field':
      return {};
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

/** `flow` with the guess `a` set the way `dir`, as guessesOf tries it alone; none when it can't be. Guesses set one after
 *  another this way are tried together. */
export const withGuess = (
  flow: Flow,
  a: Assumption,
  dir: 'lower' | 'higher',
  busiest: ReadonlyMap<string, number> = new Map(),
): Side | undefined => tryOne(flow, a, busiest)[dir];

/** Every guess of `flow` in the order a case meets them, each with the ways it can be tried, `busiest` being what busiestWeeks
 *  found: someone with no limit who is not in it is not tried. None when it has no volume. */
export const guessesOf = (flow: Flow, busiest: ReadonlyMap<string, number> = new Map()): Tryable[] =>
  assumptions(flow)
    .filter(a => a.guess)
    .map(a => ({ key: keyOf(a), guess: a, ...tryOne(flow, a, busiest) }));
