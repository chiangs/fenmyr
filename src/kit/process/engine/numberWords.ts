import { assumptions } from './assumptions.ts';
import { workUnits } from './clock.ts';
import { hoursText, show } from './cond.ts';
import type { Busy, Field, Flow, Handles, InProgress, Meets, Mix, Move, People, Source, Step, Volume } from './flow.ts';
import { spanOfDay } from './hours.ts';
import { isSaid } from './volume.ts';
import { personName, stepName } from './words.ts';
import { withWork } from './work.ts';

// The numbers a simulation is made from, in the words a person would use to check them, as the spec and the comparison say
// them: "6 ideas a week for 26 weeks", "12 ideas a week in weeks 10 to 14", "Sent back 35% of the time", "Legal handles 3 a week", "The board meets every 4
// weeks and takes up to 10", "Legal has 2 people", "Legal works 08:00 to 16:00", "Triage is 2 hours of work". A number nobody said, no card, request or
// control, says it is a guess. Pure.

const andList = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** A share as a person writes it: 0.35 is "35%", and a third "33.3%". */
export const percent = (of: number): string => `${Math.round(of * 1000) / 10}%`;

/** How many cases come in, by what the board calls one and several: "6 ideas a week for 26 weeks". */
export const volumeText = (v: Volume): string =>
  `${v.perWeek} ${v.perWeek === 1 ? v.one : v.many} a week for ${v.weeks} ${v.weeks === 1 ? 'week' : 'weeks'}`;

/** The weeks of a busy period: "weeks 10 to 14", and "week 10" for one. */
export const busyWeeks = (b: Busy): string =>
  b.fromWeek === b.toWeek ? `week ${b.fromWeek}` : `weeks ${b.fromWeek} to ${b.toWeek}`;

/** How many come in in a busy period: "12 ideas a week". */
export const busyRate = (v: Volume, b: Busy): string => `${b.perWeek} ${b.perWeek === 1 ? v.one : v.many} a week`;

/** A busy period as a whole: "12 ideas a week in weeks 10 to 14". */
export const busyText = (v: Volume, b: Busy): string => `${busyRate(v, b)} in ${busyWeeks(b)}`;

/** How many are in progress as a run begins: "20 ideas". */
export const inProgressText = (v: Volume, g: InProgress): string => `${g.count} ${g.count === 1 ? v.one : v.many}`;

/** When cases come in: "in the office day, Monday to Friday", or "at any hour of any day". */
export const arriveText = (at: 'office' | 'always'): string =>
  at === 'always' ? 'at any hour of any day' : 'in the office day, Monday to Friday';

/** The volume with its busy periods and those in progress as it starts: "6 ideas a week for 26 weeks, and 12 ideas a week in
 *  weeks 10 to 14, and 20 ideas in progress as it starts". */
export const volumeWhole = (v: Volume): string =>
  [
    volumeText(v),
    ...(v.busy ?? []).map(b => busyText(v, b)),
    ...(v.inProgress ? [`${inProgressText(v, v.inProgress)} in progress as it starts`] : []),
  ].join(', and ');

/** How often a choice is made, in the wire's own words for it: "Sent back 35% of the time". */
const shareText = (choice: string, of: number): string => `${choice} ${percent(of)} of the time`;

/** What a role takes on, said of whoever it is: "handles 3 a week", and with the name, "Legal handles 3 a week". */
export const handlesWords = (h: Handles): string => `handles ${h.cases} a ${h.per}`;
const handlesText = (name: string, h: Handles): string => `${name} ${handlesWords(h)}`;

/** When a role meets and what it takes then, said of whoever it is: "meets every 4 weeks and takes up to 10". */
export const meetsWords = (m: Meets): string =>
  `meets ${m.everyWeeks === 1 ? 'every week' : `every ${m.everyWeeks} weeks`} and takes up to ${m.upTo}`;
const meetsText = (name: string, m: Meets): string => `${name} ${meetsWords(m)}`;

/** How many people a role has: "1 person", "2 people". */
export const peopleText = (n: number): string => (n === 1 ? '1 person' : `${n} people`);
/** How many people a role has, said of whoever it is: "has 2 people". */
export const peopleWords = (p: People): string => `has ${peopleText(p.count)}`;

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

// how much of a step is work, where it says: "Triage is 2 hours of work", a pure wait "Wait for parts is no work", and a step
// of someone's all through "Review is all work". Work is done in its role's working hours, so a day of it is their day
// (`day`), as the box where it is typed counts it
const workText = (step: Step, work: number, day: number): string =>
  said(step.workSaid ?? { cards: [] }, `${step.name} is ${work === 0 ? 'no work' : `${hoursText(work, day)} of work`}`);
const allWorkText = (step: Step): string => said(step.workSaid ?? { cards: [] }, `${step.name} is all work`);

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

/** Each number the flow says, in a line, in the order of the volume, the fields, the choices, the people, the work of steps
 *  and the hours people work. Nothing for a number that isn't there, but no limit for someone on the main path, all of a
 *  step's time as work for someone with people, and an office day for those whose hours matter are guesses
 *  (assumptions.ts), so each has a line, and a step said to be all work has one that says so. */
export function numberLines(flow: Flow): string[] {
  const { volume: v } = flow;
  const going = v?.inProgress
    ? [said(v.inProgress, `${inProgressText(v, v.inProgress)} in progress as it starts`)]
    : [];
  const volume = v ? [said(v, volumeText(v)), ...(v.busy ?? []).map(b => said(b, busyText(v, b))), ...going] : [];
  const fields = flow.fields.flatMap(f => (f.mix ? [said(f.mix, mixText(flow, f, f.mix))] : []));
  const choices = sharing(flow).flatMap(m =>
    m.share && m.choice !== undefined
      ? [said(m.share, `${shareText(m.choice, m.share.of)}, after ${stepName(flow, m.from)}`)]
      : [],
  );
  const assumed = assumptions(flow);
  const free = new Set(assumed.flatMap(a => (a.kind === 'nolimit' && a.guess ? [a.id] : [])));
  const whole = new Set(assumed.flatMap(a => (a.kind === 'work' && a.whole ? [a.id] : [])));
  const people = flow.people.flatMap(p => [
    ...(p.handles ? [said(p.handles, handlesText(p.name, p.handles))] : []),
    ...(p.meets ? [said(p.meets, meetsText(p.name, p.meets))] : []),
    ...(p.people ? [said(p.people, `${p.name} ${peopleWords(p.people)}`)] : []),
    ...(free.has(p.id) ? [said({ cards: [] }, `${p.name} has no limit`)] : []),
  ]);
  const work = flow.steps.flatMap(s => {
    const { day } = workUnits(flow, s.id);
    if (s.work !== undefined) return [workText(s, s.work, day)];
    if (s.allWork === true && whole.has(s.id)) return [allWorkText(s)];
    // a guess that all of a step is work is the hours its role works in its time, which are fewer than that time over a night
    return whole.has(s.id) ? [workText(s, withWork(flow, s).work ?? s.takes, day)] : [];
  });
  const hours = assumed.flatMap(a => {
    // the office day nobody works by is for the cases coming in, which the spec doesn't give a line
    if (a.kind !== 'hours' || a.people.length === 0) return [];
    const names = a.people.map(id => personName(flow, id));
    const [one] = names;
    const last = names.length > 1 ? ` and ${names.at(-1)}` : '';
    const who =
      one !== undefined && names.length === 1 ? `${one} works` : `${names.slice(0, -1).join(', ')}${last} work`;
    return [said(a, `${who} ${spanOfDay(a.value)}`)];
  });
  return [...volume, ...fields, ...choices, ...people, ...work, ...hours].map(line => `${line}.`);
}
