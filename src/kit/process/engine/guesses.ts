import { type Assumption, assumptions, keyOf } from './assumptions.ts';
import type { Flow } from './flow.ts';
import { withNumber } from './numberControls.ts';
import { MOST_CASES, startedBy } from './volume.ts';

// The guesses a simulation rests on, each with the flow as it is when the guess is lower and when it is higher, to see which
// ones the result depends on. A share is tried at half and at one and a half times, kept within 0 and 1, and a number of
// cases and a step's time at half and at double. A way that would change nothing, or that the flow can't take, is left out. The shares at its
// step follow a share as they do for a control (numberControls.ts), and the flow it is given is changed in the numbers and
// nowhere else, so the same cases are made. A guess about how a field varies has no number to try. Pure.

/** One way of trying a guess: the flow with it set to `value`, a share from 0 to 1, a number of cases or of hours. */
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

function tryOne(flow: Flow, a: Assumption): Pick<Tryable, 'lower' | 'higher'> {
  switch (a.kind) {
    case 'volume': {
      const { perWeek, weeks } = a.value;
      const make = (to: number): Flow | undefined => {
        const made = startedBy(to, weeks);
        return flow.volume && made >= 1 && made <= MOST_CASES
          ? { ...flow, volume: { ...flow.volume, perWeek: to } }
          : undefined;
      };
      return sides(perWeek, round(perWeek / 2), perWeek * 2, make);
    }
    case 'takes': {
      const make = (to: number): Flow => ({
        ...flow,
        steps: flow.steps.map(s => (s.id === a.id ? { ...s, takes: to } : s)),
      });
      return sides(a.value, round(a.value / 2), a.value * 2, make);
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
        to > 0 ? withPerson(flow, a.id, p => ({ ...p, handles: { ...a.value, cases: to, per } })) : undefined;
      return sides(cases, round(cases / 2), cases * 2, make);
    }
    case 'meets': {
      const { upTo } = a.value;
      const make = (to: number): Flow | undefined =>
        withPerson(flow, a.id, p => ({ ...p, meets: { ...a.value, upTo: to } }));
      return sides(upTo, Math.max(1, Math.round(upTo / 2)), upTo * 2, make);
    }
    case 'field':
    case 'nolimit':
      return {};
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
}

/** Every guess of `flow` in the order a case meets them, each with the ways it can be tried. None when it has no volume. */
export const guessesOf = (flow: Flow): Tryable[] =>
  assumptions(flow)
    .filter(a => a.guess)
    .map(a => ({ key: keyOf(a), guess: a, ...tryOne(flow, a) }));
