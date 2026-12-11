import { hoursText } from '../engine/cond.ts';
import type { Field, Flow } from '../engine/flow.ts';
import type { Try } from '../engine/tries.ts';
import { personName, stepName } from '../engine/words.ts';
import { moveWords } from './caseWords.ts';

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

// A number of hours as the two boxes it is typed in
export function daysAndHours(hours: number | undefined): { days: string; hours: string } {
  if (hours === undefined) return { days: '', hours: '' };
  const days = Math.floor(hours / 24);
  return { days: days === 0 ? '' : String(days), hours: String(Math.round((hours - days * 24) * 100) / 100) };
}

// the hours typed as days and hours, either of which may be left empty, and nothing when neither is a number
export function hoursFrom(days: string, hours: string): number | undefined {
  if (days.trim() === '' && hours.trim() === '') return undefined;
  const total = Number(days.trim() === '' ? 0 : days) * 24 + Number(hours.trim() === '' ? 0 : hours);
  return Number.isFinite(total) ? Math.round(total * 1e6) / 1e6 : undefined;
}

export function amountFrom(text: string): number | undefined {
  const n = Number(text);
  return text.trim() === '' || !Number.isFinite(n) ? undefined : n;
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
