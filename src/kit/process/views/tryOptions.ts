import { hoursText } from '../engine/cond.ts';
import type { Field, Flow, Step } from '../engine/flow.ts';
import { certain, soonerFlow, startedBy } from '../engine/sooner.ts';
import type { Try } from '../engine/tries.ts';
import { personName, stepName, targetName } from '../engine/words.ts';
import { partsOf } from '../engine/workTry.ts';
import { moveWords } from './caseWords.ts';
import { andList } from './roleWords.ts';
import { CLOCK, type Scale, workScale } from './simTime.ts';

// What the person can pick to try, in the names the flow gives its parts and never an id, and what they typed read as the
// number it is. Pure, so Node can read it without drawing anything.

export type Pick = { value: string; label: string };

type NumberTry = Extract<Try, { kind: 'number' }>;

// A number of the flow the person can change: what it says now, how it is typed (hours as days and hours, as hoursText
// writes them; an amount as the number the condition compares, in the units of its field, with the field's name and the
// currency it is in) and the try that sets it
export type Target = {
  key: string;
  label: string;
  unit: 'hours' | 'amount';
  now: number | undefined;
  // the name of what is typed and what is written before it, for an amount
  noun: string;
  prefix: string;
  make: (value: number) => NumberTry;
};

function target(
  label: string,
  now: number | undefined,
  t: Omit<NumberTry, 'value'>,
  amount?: Field,
  currency = '',
): Target {
  const noun = amount?.label ?? '';
  const prefix = amount?.type === 'money' ? currency : '';
  const unit = amount ? 'amount' : 'hours';
  return { key: `${t.part}.${t.id}.${t.field}`, label, unit, now, noun, prefix, make: value => ({ ...t, value }) };
}

// a move's condition on one number, a reminder's wait and repeat, and the hours a step takes
export function targets(flow: Flow): Target[] {
  const moves = flow.moves.flatMap(m => {
    const c = m.if;
    const field = c?.kind === 'field' ? flow.fields.find(f => f.id === c.field) : undefined;
    if (c?.kind !== 'field' || c.op === 'set' || typeof c.value !== 'number') return [];
    if (field?.type !== 'money' && field?.type !== 'number') return [];
    const { path, how } = moveWords(flow, m);
    const t = { kind: 'number', part: 'moves', id: m.id, field: 'value' } as const;
    return [target(`${path}, ${how}`, c.value, t, field, flow.currency)];
  });
  const reminders = flow.reminders.flatMap(r => {
    const to = flow.messages.find(m => m.id === r.send)?.to;
    const who = to === undefined ? 'someone' : personName(flow, to);
    const every = r.every === undefined ? 'once' : hoursText(r.every);
    const t = { kind: 'number', part: 'reminders', id: r.id } as const;
    return [
      target(`Remind ${who} after (now ${hoursText(r.after)})`, r.after, { ...t, field: 'after' }),
      target(`Remind ${who} every (now ${every})`, r.every, { ...t, field: 'every' }),
    ];
  });
  const steps = flow.steps.map(s =>
    target(`${s.name} takes (now ${hoursText(s.takes)})`, s.takes, {
      kind: 'number',
      part: 'steps',
      id: s.id,
      field: 'takes',
    }),
  );
  return [...moves, ...reminders, ...steps];
}

// A number of hours as the two boxes it is typed in, in the days of the `scale`: the clock's, or a role's working days for a
// step's work
export function daysAndHours(hours: number | undefined, scale: Scale = CLOCK): { days: string; hours: string } {
  if (hours === undefined) return { days: '', hours: '' };
  const days = Math.floor(hours / scale.days);
  return { days: days === 0 ? '' : String(days), hours: String(Math.round((hours - days * scale.days) * 100) / 100) };
}

// the hours typed as days and hours, either of which may be left empty, and nothing when neither is a number
export function hoursFrom(days: string, hours: string, scale: Scale = CLOCK): number | undefined {
  if (days.trim() === '' && hours.trim() === '') return undefined;
  const total = Number(days.trim() === '' ? 0 : days) * scale.days + Number(hours.trim() === '' ? 0 : hours);
  return Number.isFinite(total) ? Math.round(total * 1e6) / 1e6 : undefined;
}

export function amountFrom(text: string): number | undefined {
  const n = Number(text);
  return text.trim() === '' || !Number.isFinite(n) ? undefined : n;
}

/** A part of a step's time a try can cut: its work, or the waiting after it. */
export type Part = 'work' | 'wait';

/** The steps with some of `part`, in the flow's order, each with how long that part is now and its hours for the boxes. A
 *  step's work is told in its role's working days. */
export function partSteps(flow: Flow, part: Part): (Pick & { hours: number })[] {
  return flow.steps.flatMap(s => {
    const hours = partsOf(flow, s)?.[part] ?? 0;
    if (hours <= 0) return [];
    const now =
      part === 'work' ? `${hoursText(hours, workScale(flow, s.id).days)} of work` : `waits ${hoursText(hours)}`;
    return [{ value: s.id, label: `${s.name}, now ${now}`, hours }];
  });
}

export const peopleOf = (flow: Flow): Pick[] => flow.people.map(p => ({ value: p.id, label: `${p.name} · ${p.role}` }));

// every step but the first, which every case starts at and so can't be skipped
export const skippable = (flow: Flow): Pick[] =>
  flow.steps.slice(1).map(s => ({ value: s.id, label: `${s.name} · ${personName(flow, s.by)}` }));

export const stepsOf = (flow: Flow): Pick[] =>
  flow.steps.map(s => ({ value: s.id, label: `${stepName(flow, s.id)} · ${personName(flow, s.by)}` }));

export const pathsOf = (flow: Flow): Pick[] =>
  flow.moves.map(m => {
    const { path, how } = moveWords(flow, m);
    return { value: m.id, label: how === '' ? path : `${path}, ${how}` };
  });

export const messagesOf = (flow: Flow): Pick[] =>
  flow.messages.map(m => ({ value: m.id, label: `${m.subject} · to ${personName(flow, m.to)}` }));

// what anyone may do, or a step asks for, each once: what a person might be granted
export const authorities = (flow: Flow): string[] => [
  ...new Set([
    ...flow.people.flatMap(p => p.authority),
    ...flow.steps.flatMap(s => (s.needs === undefined ? [] : [s.needs])),
  ]),
];

// the value of a picker that is one of its options, or the first when it is not (nothing picked yet, or the options moved on)
export const chosen = (value: string, options: Pick[]): string =>
  options.some(o => o.value === value) ? value : (options[0]?.value ?? '');

// Whether `step` can start right after `after` and that does something, which is what the engine says (soonerFlow): it
// gives back the flow itself when the step already does
const canFollow = (flow: Flow, step: string, after: string): boolean => {
  const made = soonerFlow(flow, step, after);
  return typeof made !== 'string' && made !== flow;
};

// how many moves each step is from the first, which is where every case starts; a step nothing reaches has no place
function hopsFromStart(flow: Flow): Map<string, number> {
  const hops = new Map<string, number>();
  const first = flow.steps[0]?.id;
  if (first === undefined) return hops;
  hops.set(first, 0);
  const todo = [first];
  for (let id = todo.shift(); id !== undefined; id = todo.shift()) {
    const next = (hops.get(id) ?? 0) + 1;
    for (const to of flow.moves.filter(m => m.from === id).flatMap(m => m.to)) {
      if (hops.has(to) || !flow.steps.some(s => s.id === to)) continue;
      hops.set(to, next);
      todo.push(to);
    }
  }
  return hops;
}

/** The steps `step` may start right after, earliest first (fewest moves from the first step, then the flow's own order).
 *  Each is one the engine accepts, so nothing here is left out when it is tried, and one no case can reach, such as a step
 *  whose only path was turned off, is not offered. */
export function soonerAfter(flow: Flow, step: string): Pick[] {
  const hops = hopsFromStart(flow);
  if (!hops.has(step)) return [];
  return flow.steps
    .filter(s => hops.has(s.id) && s.id !== step && canFollow(flow, step, s.id))
    .toSorted((a, b) => (hops.get(a.id) ?? 0) - (hops.get(b.id) ?? 0))
    .map(s => ({ value: s.id, label: `${stepName(flow, s.id)} · ${personName(flow, s.by)}` }));
}

/** The steps that can start sooner, after at least one other, in the flow's order, but with those that would change more
 *  than when they start last: a step that waits for others, and one that only some cases do after any step it may follow. */
export function soonerSteps(flow: Flow): Pick[] {
  const hops = hopsFromStart(flow);
  const live = flow.steps.filter(s => hops.has(s.id));
  const follows = (step: string) => live.filter(a => a.id !== step && canFollow(flow, step, a.id));
  const plain = (s: Step) => !s.join && follows(s.id).some(a => certain(flow, a.id, s.id));
  const can = live.filter(s => follows(s.id).length > 0);
  return [...can.filter(plain), ...can.filter(s => !plain(s))].map(s => ({
    value: s.id,
    label: `${stepName(flow, s.id)} · ${personName(flow, s.by)}`,
  }));
}

/** What starting `step` right after `after` does, in words: what it runs beside, what then waits for both, and what else it
 *  changes, that a step waiting for others no longer does and that one only some cases do is done in every case that gets to
 *  `after`. Nothing when the engine can't do it. */
export function soonerWords(flow: Flow, step: string, after: string): string {
  if (!canFollow(flow, step, after)) return '';
  const beside = [...new Set(startedBy(flow, step, after).flatMap(m => m.to))].filter(to => to !== step);
  const waits = (flow.moves.find(m => m.from === step)?.to ?? []).filter(to => flow.steps.some(s => s.id === to));
  const runs =
    beside.length > 0
      ? `It runs alongside ${andList(beside.map(to => targetName(flow, to)))}.`
      : `It starts right after ${stepName(flow, after)}.`;
  const then =
    waits.length > 0
      ? ` ${andList(waits.map(to => stepName(flow, to)))} ${waits.length === 1 ? 'waits' : 'wait'} for both.`
      : '';
  const name = stepName(flow, step);
  const alone = flow.steps.find(s => s.id === step)?.join ? ` ${name} no longer waits for the steps before it.` : '';
  const always = certain(flow, after, step)
    ? ''
    : ` Only some cases get to ${name} now. With this, every case that gets to ${stepName(flow, after)} does it.`;
  return `${runs}${then}${alone}${always}`;
}
