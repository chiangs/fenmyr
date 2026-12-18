import { hoursText } from '../engine/cond.ts';
import type { Case, Cond, Field, Flow, Hours, Move, Rule, Value } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import {
  choiceWords,
  condText,
  endName,
  overCap,
  personName,
  stepName,
  targetName,
  valueText,
} from '../engine/words.ts';

// What the Cases view says about each case, worked out from a flow and the runs of its cases, as pure functions so Node
// can read it without drawing anything. `runs[i]` is the run of `flow.cases[i]`.

export type Row = {
  id: string;
  name: string;
  // one for each field in `readFields`, empty where the case gives none
  values: string[];
  // what people chose, one line for each step the case chooses at
  choices: string[];
  path: string;
  outcome: string;
  took: string;
  // the rules the case broke, and what was not so that let it break them
  broke: { rule: string; went: string }[];
  // "Waited 3 days with Priya" when a reminder went out
  waited: string | undefined;
  // each move the case took, with what the board asked of it
  moves: { path: string; how: string }[];
};

function fieldsIn(c: Cond): string[] {
  switch (c.kind) {
    case 'all':
    case 'any':
      return c.of.flatMap(fieldsIn);
    case 'not':
      return fieldsIn(c.of);
    case 'field':
      return [c.field];
    case 'visited':
    case 'ended':
    case 'knows':
      return [];
    default: {
      const unhandled: never = c;
      return unhandled;
    }
  }
}

// The fields the flow's conditions read, in the flow's own order: what a case's path can turn on.
export function conditionFields(flow: Flow): Field[] {
  const read = new Set([
    ...flow.moves.flatMap(m => (m.if ? fieldsIn(m.if) : [])),
    ...flow.rules.flatMap(r => [...(r.if ? fieldsIn(r.if) : []), ...fieldsIn(r.must)]),
  ]);
  return flow.fields.filter(f => read.has(f.id));
}

// Those that some case starts with a value for. A field only the steps fill in has nothing to show beside a case.
export function readFields(flow: Flow): Field[] {
  return conditionFields(flow).filter(f => flow.cases.some(k => given(k.values[f.id]) !== undefined));
}

// a value a case gives, or nothing where it gives none
const given = (v: Value | undefined): Value | undefined => (v === '' ? undefined : v);

// What is true when `c` is not: a rule's `must` turned round says what the case did instead. The parts of an all or an
// any turn round too, so "not A and not B" reads "A or B".
function against(c: Cond): Cond {
  switch (c.kind) {
    case 'all':
      return { kind: 'any', of: c.of.map(against) };
    case 'any':
      return { kind: 'all', of: c.of.map(against) };
    case 'not':
      return c.of;
    case 'field':
    case 'visited':
    case 'ended':
    case 'knows':
      return { kind: 'not', of: c };
    default: {
      const unhandled: never = c;
      return unhandled;
    }
  }
}

// One line per person, their choices in the order of the steps (the path already names the steps): "Dana: Eligible,
// Send back then Complete"
function choiceLines(flow: Flow, kase: Case): string[] {
  const byPerson = new Map<string, string[]>();
  for (const s of flow.steps) {
    const picks = kase.choices[s.id];
    if (picks) byPerson.set(s.by, [...(byPerson.get(s.by) ?? []), picks.join(' then ')]);
  }
  return [...byPerson].map(([person, picks]) => `${personName(flow, person)}: ${picks.join(', ')}`);
}

export function outcomeText(flow: Flow, o: Outcome): string {
  if (o.loop !== undefined) return `Cut off: ${overCap(flow, o.loop)}`;
  return o.end === undefined ? 'No end reached' : endName(flow, o.end);
}

// the first reminder that went out, as the person it waited on and for how long
export function waitOf(flow: Flow, o: Outcome): { person: string; hours: Hours } | undefined {
  const sent = o.events.find(e => e.kind === 'reminder');
  const reminder = sent && flow.reminders.find(r => r.id === sent.reminder);
  const step = reminder && flow.steps.find(s => s.id === reminder.at);
  const began = step && o.events.findLast(e => e.kind === 'start' && e.step === step.id && e.at <= sent.at);
  return sent && step && began ? { person: step.by, hours: sent.at - began.at } : undefined;
}

function waitedText(flow: Flow, o: Outcome): string | undefined {
  const wait = waitOf(flow, o);
  return wait && `Waited ${hoursText(wait.hours)} with ${personName(flow, wait.person)}`;
}

// one move as words, "Manager approves → Pay" and what it asks of a case: "after Approve, when Amount is £1,001 or less",
// and for an optional path that it is one, and the wire's words when they say more than where it leads: "optional, chosen
// as If unsure"
export function moveWords(flow: Flow, move: Move): Row['moves'][number] {
  const said = move.optional ? choiceWords(flow, move) : undefined;
  const how = move.optional
    ? ['optional', said === undefined ? '' : `chosen as ${said}`]
    : [move.choice === undefined ? '' : `after ${move.choice}`, move.if ? `when ${condText(move.if, flow)}` : ''];
  const path = `${stepName(flow, move.from)} → ${move.to.map(t => targetName(flow, t)).join(' and ')}`;
  return { path, how: how.filter(x => x !== '').join(', ') };
}

function movesTaken(flow: Flow, o: Outcome): Row['moves'] {
  return o.events.flatMap(e => {
    const move = e.kind === 'move' ? flow.moves.find(m => m.id === e.move) : undefined;
    return move ? [moveWords(flow, move)] : [];
  });
}

const brokenBy = (flow: Flow, o: Outcome): Rule[] => flow.rules.filter(r => o.broken.includes(r.id));

// `fields` are the columns the rows are drawn under, the flow's own by default
export function caseRows(flow: Flow, runs: Outcome[], fields: Field[] = readFields(flow)): Row[] {
  return flow.cases.flatMap((kase, i) => {
    const o = runs[i];
    if (!o) return [];
    return [
      {
        id: kase.id,
        name: kase.name,
        values: fields.map(f => {
          const v = given(kase.values[f.id]);
          return v === undefined ? '' : valueText(flow, f.id, v);
        }),
        choices: choiceLines(flow, kase),
        path: o.path.map(id => stepName(flow, id)).join(' → '),
        outcome: outcomeText(flow, o),
        took: hoursText(o.hours),
        broke: brokenBy(flow, o).map(r => ({ rule: r.text, went: condText(against(r.must), flow) })),
        waited: waitedText(flow, o),
        moves: movesTaken(flow, o),
      },
    ];
  });
}

export type Part = { text: string; kind: 'count' | 'broke' | 'waited' };

// "6 cases", "1 breaks a rule", "1 waited past a reminder": the last two left out when none
export function summaryParts(rows: Row[]): Part[] {
  const broke = rows.filter(r => r.broke.length > 0).length;
  const waited = rows.filter(r => r.waited !== undefined).length;
  const parts: Part[] = [{ text: `${rows.length} ${rows.length === 1 ? 'case' : 'cases'}`, kind: 'count' }];
  if (broke > 0) parts.push({ text: `${broke} ${broke === 1 ? 'breaks' : 'break'} a rule`, kind: 'broke' });
  if (waited > 0) parts.push({ text: `${waited} waited past a reminder`, kind: 'waited' });
  return parts;
}
