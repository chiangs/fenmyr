import { assumptions } from './assumptions.ts';
import { hoursText, show } from './cond.ts';
import type { Field, Flow, Handles, Meets, Mix, Move, Source, Step, Volume } from './flow.ts';
import { isSaid } from './volume.ts';
import { stepName } from './words.ts';

// The numbers a simulation is made from, in the words a person would use to check them, as the spec and the comparison say
// them: "6 ideas a week for 26 weeks", "Sent back 35% of the time", "Legal handles 3 a week", "The board meets every 4
// weeks and takes up to 10". A number nobody said, no card, request or control, says it is a guess. Pure.

const andList = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** A share as a person writes it: 0.35 is "35%", and a third "33.3%". */
export const percent = (of: number): string => `${Math.round(of * 1000) / 10}%`;

/** How many cases come in, by what the board calls one and several: "6 ideas a week for 26 weeks". */
export const volumeText = (v: Volume): string =>
  `${v.perWeek} ${v.perWeek === 1 ? v.one : v.many} a week for ${v.weeks} ${v.weeks === 1 ? 'week' : 'weeks'}`;

/** How often a choice is made, in the wire's own words for it: "Sent back 35% of the time". */
const shareText = (choice: string, of: number): string => `${choice} ${percent(of)} of the time`;

/** What a role takes on, said of whoever it is: "handles 3 a week", and with the name, "Legal handles 3 a week". */
export const handlesWords = (h: Handles): string => `handles ${h.cases} a ${h.per}`;
const handlesText = (name: string, h: Handles): string => `${name} ${handlesWords(h)}`;

/** When a role meets and what it takes then, said of whoever it is: "meets every 4 weeks and takes up to 10". */
export const meetsWords = (m: Meets): string =>
  `meets ${m.everyWeeks === 1 ? 'every week' : `every ${m.everyWeeks} weeks`} and takes up to ${m.upTo}`;
const meetsText = (name: string, m: Meets): string => `${name} ${meetsWords(m)}`;

/** How a field varies: a range for money and numbers ("£20 to £900"), and for a choice or a yes or no each value with how
 *  often it comes, in the order of its options ("Basic 50%, Plus 30% and Gold 20%"). */
export function mixValues(flow: Flow, field: Field, mix: Mix): string {
  const money = field.type === 'money';
  if ('from' in mix) return `${show(mix.from, money, flow.currency)} to ${show(mix.to, money, flow.currency)}`;
  const yesno = field.type === 'yesno';
  const parts = (yesno ? ['true', 'false'] : field.options).flatMap(value => {
    const of = mix.shares[value];
    return of === undefined ? [] : [`${yesno ? (value === 'true' ? 'yes' : 'no') : value} ${percent(of)}`];
  });
  return andList(parts);
}

/** The same as a sentence: "Amount is £20 to £900". */
const mixText = (flow: Flow, field: Field, mix: Mix): string => `${field.label} is ${mixValues(flow, field, mix)}`;

/** `text` as it is said: left as it is when somebody said it, and marked when nobody did. */
const said = (n: { cards: string[]; source?: Source }, text: string): string =>
  isSaid(n) ? text : `${text} (a guess)`;

/** How long a step takes, as the spec says it: "2 days", and "2 days (a guess)" when nobody gave it. */
export const takesText = (step: Step): string => said(step.takesSaid ?? { cards: [] }, hoursText(step.takes));

// the move that carries the share of each choice at each step, the first that has one, in the order the flow lists them
const sharing = (flow: Flow): Move[] => {
  const seen = new Set<string>();
  return flow.moves.filter(m => {
    const key = `${m.from}\n${m.choice}`;
    if (m.share === undefined || m.choice === undefined || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Each number the flow says, in a line, in the order of the volume, the fields, the choices and then the people. Nothing
 *  for a number that isn't there, but no limit for someone on the main path is a guess (assumptions.ts), so it has a line. */
export function numberLines(flow: Flow): string[] {
  const volume = flow.volume ? [said(flow.volume, volumeText(flow.volume))] : [];
  const fields = flow.fields.flatMap(f => (f.mix ? [said(f.mix, mixText(flow, f, f.mix))] : []));
  const choices = sharing(flow).flatMap(m =>
    m.share && m.choice !== undefined
      ? [said(m.share, `${shareText(m.choice, m.share.of)}, after ${stepName(flow, m.from)}`)]
      : [],
  );
  const free = new Set(assumptions(flow).flatMap(a => (a.kind === 'nolimit' && a.guess ? [a.id] : [])));
  const people = flow.people.flatMap(p => [
    ...(p.handles ? [said(p.handles, handlesText(p.name, p.handles))] : []),
    ...(p.meets ? [said(p.meets, meetsText(p.name, p.meets))] : []),
    ...(free.has(p.id) ? [said({ cards: [] }, `${p.name} has no limit`)] : []),
  ]);
  return [...volume, ...fields, ...choices, ...people].map(line => `${line}.`);
}
