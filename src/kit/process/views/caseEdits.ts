import type { Case, Field, Flow, Value } from '../engine/flow.ts';
import { isOptionalChoice } from '../engine/optionalMoves.ts';
import { fitValue } from '../engine/parse.ts';

// What the Cases view does to a case when the person changes it, as pure functions that give the changed case and leave the
// one they were given as it was, so Node can test them. What comes of each is read again by withTweaks like any case.

// A case of no values and no choices, with an id and a name no case of the flow has: "New case", then "New case 2".
export function newCase(flow: Flow): Case {
  const ids = new Set(flow.cases.map(k => k.id)),
    names = new Set(flow.cases.map(k => k.name));
  let n = 1;
  while (ids.has(`case-${n}`)) n++;
  let m = 1;
  while (names.has(m === 1 ? 'New case' : `New case ${m}`)) m++;
  return {
    id: `case-${n}`,
    name: m === 1 ? 'New case' : `New case ${m}`,
    values: {},
    choices: {},
    takes: {},
    cards: [],
  };
}

// what was typed for a field as the value it would be, or nothing where it is not one
function typed(f: Field, text: string): Value | undefined {
  switch (f.type) {
    case 'money':
    case 'number':
      return fitValue(f, text.trim() === '' ? undefined : Number(text));
    case 'yesno':
      return text === 'yes' ? true : text === 'no' ? false : undefined;
    case 'choice':
    case 'text':
      return fitValue(f, text);
    default: {
      const unhandled: never = f.type;
      return unhandled;
    }
  }
}

// `kase` with the value of `field` the person typed: nothing typed takes the value out, and what is not a value of that field
// leaves it as it was
export function withValue(kase: Case, field: Field, text: string): Case {
  const { [field.id]: _, ...rest } = kase.values;
  if (text === '') return { ...kase, values: rest };
  const v = typed(field, text);
  return v === undefined ? kase : { ...kase, values: { ...kase.values, [field.id]: v } };
}

// `kase` with the choice at its `visit`th visit to `step`: an empty one takes that visit out, and the step with it when it
// has none left
export function withChoice(kase: Case, step: string, visit: number, choice: string): Case {
  const picks = [...(kase.choices[step] ?? [])];
  if (choice === '') picks.splice(visit, 1);
  else picks[visit] = choice;
  const { [step]: _, ...rest } = kase.choices;
  return { ...kase, choices: picks.length > 0 ? { ...rest, [step]: picks } : rest };
}

// the choices the moves from a step offer, each once, in the order the moves are listed
export const offered = (flow: Flow, step: string): string[] => [
  ...new Set(flow.moves.flatMap(m => (m.from === step && m.choice !== undefined ? [m.choice] : []))),
];

// a choice as the case editor lists it: one an optional path takes says so, since a case that leaves it out takes the way on
export const choiceLabel = (flow: Flow, step: string, choice: string): string =>
  isOptionalChoice(flow, step, choice) ? `${choice} (optional)` : choice;
