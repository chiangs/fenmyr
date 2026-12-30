import { arrivalClock } from './arriveHours.ts';
import { type Assumption, assumptions, keyOf } from './assumptions.ts';
import type { Flow, Step, Volume } from './flow.ts';
import { withNumber } from './numberControls.ts';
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
// the day, all of those the guess is for at once. Someone with no limit is tried as one person, lower only, busy for the
// work of each step of theirs, or for a step that says none the hours of it done in their hours, a working day at most, as it
// ran with no limit and no more, so that it asks whether taking cases one at a time moves the result, and adds only the wait
// in that one person's line, and for the person who brings a case in, whom a limit makes staff, the wait for their day (entry.ts).
// A way that would change nothing, or that the flow can't take, is left out. The shares at its
// step follow a share as they do for a control (numberControls.ts), and the flow it is given is changed in the numbers and
// nowhere else, so the same cases are made, and come in at the hours they did (`arriving`, arriveHours.ts), though a try
// changes who the first person is or what hours someone works. The hours cases come in in, unless they are every hour
// already, are tried as any hour of any day, higher only, which is the one try that changes when they come in. A guess about
// how a field varies has no number to try, nor has an office day that only cases follow. Pure.

/** One way of trying a guess: the flow with it set to `value`, a share from 0 to 1, a number of cases or of hours (in a week,
 *  for when cases come in), or for how far a step's time varies, the slowest of 8 in 10 visits over the quickest. */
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

// the flow with its volume changed, when that makes at least one case on average and no more than are ever made
function withVolume(flow: Flow, change: (v: Volume) => Volume): Flow | undefined {
  const volume = flow.volume && change(flow.volume);
  if (!volume) return undefined;
  const made = casesOf(volume);
  return made >= 1 && made <= MOST_CASES ? { ...flow, volume } : undefined;
}

function tryGuess(flow: Flow, a: Assumption): Pick<Tryable, 'lower' | 'higher'> {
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
      // all of a step's time is the hours its person works in it, so the less it is tried at holds them for half of those
      // and leaves the step's own time as it was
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
    case 'nolimit':
      // one person is the fewest a role can have: each case holds them for its step's work, or for the hours of it done in
      // their hours when it says none, a working day at most, so the cases queue behind it. Someone whose step brings a case in
      // is then staff who take it in their hours, as they are once a card says how many they are (entry.ts), so theirs adds the
      // wait for their day too
      return {
        lower: {
          flow: withPerson(flow, a.id, p => ({ ...withLimit(p, { people: { count: 1, cards: [] } }), asTimed: true })),
          value: 1,
        },
      };
    case 'hours': {
      // the office day that only cases come in in has nobody's hours to move
      if (a.people.length === 0) return {};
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
    case 'arrive': {
      // the hours cases come in in, the office day or someone's, are tried against any hour of any day, the week's 168 hours,
      // higher only: it is the one way the guess can be wrong, and the cases are made as before, since only when they come in
      // changes
      if (a.value !== 'office') return {};
      const always = withVolume(flow, v => ({ ...v, arrive: { at: 'always', cards: [] } }));
      return always ? { higher: { flow: always, value: 168 } } : {};
    }
    case 'field':
      return {};
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

// a way of trying a guess, made from `flow`, whose cases come in at the hours they do in `flow` however the guess moves who the
// first person is or what hours they work, so that what is tried is the guess and not when cases come in
const held = (flow: Flow, side: Side): Side => ({ ...side, flow: { ...side.flow, arriving: arrivalClock(flow) } });

// the ways of trying the guess `a`: when cases come in is the one guess that changes when they do
function tryOne(flow: Flow, a: Assumption): Pick<Tryable, 'lower' | 'higher'> {
  const tries = tryGuess(flow, a);
  if (a.kind === 'arrive') return tries;
  const { lower, higher } = tries;
  return { ...(lower ? { lower: held(flow, lower) } : {}), ...(higher ? { higher: held(flow, higher) } : {}) };
}

/** `flow` with the guess `a` set the way `dir`, as guessesOf tries it alone; none when it can't be. Guesses set one after
 *  another this way are tried together. */
export const withGuess = (flow: Flow, a: Assumption, dir: 'lower' | 'higher'): Side | undefined => tryOne(flow, a)[dir];

/** Every guess of `flow` in the order a case meets them, each with the ways it can be tried. None when it has no volume. */
export const guessesOf = (flow: Flow): Tryable[] =>
  assumptions(flow)
    .filter(a => a.guess)
    .map(a => ({ key: keyOf(a), guess: a, ...tryOne(flow, a) }));
