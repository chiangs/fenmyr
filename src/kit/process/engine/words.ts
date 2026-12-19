import { show } from './cond.ts';
import type { Cond, Flow, Move, Value } from './flow.ts';
import { MAX_VISITS } from './run.ts';

// A flow's conditions, and what they and its steps name, in the words a person would use to check the process: field
// labels, step and end names, people's names and money with its currency, never an id. Pure, so the written spec and the
// views say the same thing and Node can test it.

type FieldCond = Extract<Cond, { kind: 'field' }>;

const nameOf = (list: { id: string; name: string }[], id: string): string => list.find(x => x.id === id)?.name ?? id;

export const fieldLabel = (flow: Flow, id: string): string => flow.fields.find(f => f.id === id)?.label ?? id;
export const stepName = (flow: Flow, id: string): string => nameOf(flow.steps, id);
export const endName = (flow: Flow, id: string): string => nameOf(flow.ends, id);
export const personName = (flow: Flow, id: string): string => nameOf(flow.people, id);
export const orgName = (flow: Flow, id: string): string => nameOf(flow.orgs, id);

/** Why a case was cut off, with nothing before it: "reached more than 50 times". */
export const OVER_CAP = `reached more than ${MAX_VISITS} times`;
/** Why a case was cut off at `step`: "Check was reached more than 50 times". */
export const overCap = (flow: Flow, step: string): string => `${stepName(flow, step)} was ${OVER_CAP}`;

// where a move goes: a step or an end
export const targetName = (flow: Flow, id: string): string =>
  flow.steps.some(s => s.id === id) ? stepName(flow, id) : endName(flow, id);

// The words on an optional move's wire when they say more than where it leads, since a wire with none is named for where
// it leads: "If unsure" for a path to Legal review, and nothing for one that is only "Legal review".
export function choiceWords(flow: Flow, m: Move): string | undefined {
  const named = (t: string) => targetName(flow, t).trim().toLowerCase();
  const said = m.choice?.trim();
  return said === undefined || said === '' || m.to.some(t => named(t) === said.toLowerCase()) ? undefined : said;
}

// a value as the flow's own messages write it: money with the currency, a yes or no as words
export const valueText = (flow: Flow, field: string, v: Value): string =>
  show(v, flow.fields.find(f => f.id === field)?.type === 'money', flow.currency);

const AFTER_IS: Record<Exclude<FieldCond['op'], 'set'>, (v: string) => string> = {
  '<': v => `under ${v}`,
  '<=': v => `${v} or less`,
  '=': v => v,
  '!=': v => `not ${v}`,
  '>=': v => `${v} or more`,
  '>': v => `over ${v}`,
};

export const condText = (c: Cond, flow: Flow): string => say(c, flow, false);

// `within` is true for a part of an all or an any, so a part with an "and" or an "or" of its own is bracketed and the
// whole reads one way only
function say(c: Cond, flow: Flow, within: boolean): string {
  switch (c.kind) {
    case 'all':
      return group('all', c.of, flow, within);
    case 'any':
      return group('any', c.of, flow, within);
    case 'not':
      return negated(c.of, flow, within);
    case 'field':
      return fieldText(c, flow, false);
    case 'visited':
      return `${stepName(flow, c.step)} has happened`;
    case 'ended':
      return `the case ended ${endName(flow, c.end)}`;
    case 'knows':
      return `${personName(flow, c.person)} knows ${fieldLabel(flow, c.field)}`;
    default: {
      const unhandled: never = c;
      return unhandled;
    }
  }
}

// What "not" says of each kind, in as few words as read right: only a whole all or any needs "it is not the case that".
function negated(c: Cond, flow: Flow, within: boolean): string {
  switch (c.kind) {
    case 'field':
      return fieldText(c, flow, true);
    case 'visited':
      return `${stepName(flow, c.step)} has not happened`;
    case 'ended':
      return `the case did not end ${endName(flow, c.end)}`;
    case 'knows':
      return `${personName(flow, c.person)} does not know ${fieldLabel(flow, c.field)}`;
    case 'not':
      return say(c.of, flow, within);
    case 'all':
    case 'any': {
      const text = `it is not the case that ${say(c, flow, false)}`;
      return within ? `(${text})` : text;
    }
    default: {
      const unhandled: never = c;
      return unhandled;
    }
  }
}

// An all inside an all, or an any inside an any, says nothing more than its parts side by side.
const flatten = (kind: 'all' | 'any', of: Cond[]): Cond[] =>
  of.flatMap(x => (x.kind === kind ? flatten(kind, x.of) : [x]));

function group(kind: 'all' | 'any', of: Cond[], flow: Flow, within: boolean): string {
  const parts = flatten(kind, of);
  const [only] = parts;
  if (only === undefined) return kind === 'all' ? 'always' : 'never';
  if (parts.length === 1) return say(only, flow, within);
  const text = parts.map(x => say(x, flow, true)).join(kind === 'all' ? ' and ' : ' or ');
  return within ? `(${text})` : text;
}

function fieldText(c: FieldCond, flow: Flow, not: boolean): string {
  const label = fieldLabel(flow, c.field);
  if (c.op === 'set') return `${label} is ${not ? 'not ' : ''}filled in`;
  const v = c.value === undefined ? '' : valueText(flow, c.field, c.value);
  // "is not" the other way round is plain "is", so != under a not is just =
  if (not && c.op === '!=') return `${label} is ${v}`;
  return `${label} is ${not ? 'not ' : ''}${AFTER_IS[c.op](v)}`;
}
