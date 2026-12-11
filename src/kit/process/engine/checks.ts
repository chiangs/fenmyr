import type { Flow, Hours, Person, Step } from './flow.ts';
import { reaches } from './reach.ts';
import type { Outcome } from './run.ts';

// What a process gets wrong by its shape alone, before any case runs, and what each role carries, as pure functions of a
// flow (and, for hours and messages, of the runs of its cases) so a view can draw them and Node can test them.

// What each finding says, in the words a person reads:
// - no-authority: the step asks its person for something they have no authority for, and `holders` says who has it
// - unseen: the step uses a field its person can't see, so they decide without it
// - unreachable: no path of moves leads from the first step to this one, so no case ever does it
// - idle: the person does no step and is sent no message, so the process never asks anything of them
export type Finding =
  | { kind: 'no-authority'; step: string; person: string; needs: string; holders: string[] }
  | { kind: 'unseen'; step: string; person: string; field: string }
  | { kind: 'unreachable'; step: string }
  | { kind: 'idle'; person: string };

// In the flow's order: each step's findings (no authority, then each unseen field in the order the step uses them, then
// unreachable), then the people who are idle.
export function findings(flow: Flow): Finding[] {
  const first = flow.steps[0]?.id;
  const busy = new Set([...flow.steps.map(s => s.by), ...flow.messages.map(m => m.to)]);
  return [
    ...flow.steps.flatMap(step => stepFindings(flow, step, first)),
    ...flow.people.filter(p => !busy.has(p.id)).map((p): Finding => ({ kind: 'idle', person: p.id })),
  ];
}

function stepFindings(flow: Flow, step: Step, first: string | undefined): Finding[] {
  const person = flow.people.find(p => p.id === step.by);
  const out = person ? doerFindings(flow, step, person) : [];
  if (first !== undefined && step.id !== first && !reaches(flow, first, step.id))
    out.push({ kind: 'unreachable', step: step.id });
  return out;
}

function doerFindings(flow: Flow, step: Step, person: Person): Finding[] {
  const out: Finding[] = [];
  const { needs } = step;
  if (needs !== undefined && !person.authority.includes(needs)) {
    const holders = flow.people.filter(p => p.authority.includes(needs)).map(p => p.id);
    out.push({ kind: 'no-authority', step: step.id, person: person.id, needs, holders });
  }
  for (const field of step.uses)
    if (!person.sees.includes(field)) out.push({ kind: 'unseen', step: step.id, person: person.id, field });
  return out;
}

export type RoleStat = {
  person: string;
  // the steps they do, in the flow's order
  steps: string[];
  // of those, the ones whose moves offer a choice
  decides: string[];
  // their steps' hours, summed over the runs given and divided by the number of runs
  hours: Hours;
  // messages to them over the runs given, divided by the number of runs
  told: number;
  // the steps their steps' moves lead to that someone in another organisation does; a move to two such steps counts two.
  // A person with no organisation hands nothing off, and a step done by someone with none is no other organisation's.
  handsOff: number;
};

// Hours are kept to the millionth, as the engine keeps them, so a sum of lengths that don't add up exactly stays whole.
const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

// One per person, in the flow's order. Hours count from a step's start event to its finish event in each run, so a case's
// own times and a wait for the step's days are right, and a step still running when the case stopped counts nothing.
export function roleStats(flow: Flow, runs: Outcome[]): RoleStat[] {
  const n = Math.max(runs.length, 1);
  const spent = new Map<string, Hours>();
  const told = new Map<string, number>();
  for (const o of runs) {
    for (const [step, h] of took(o)) spent.set(step, (spent.get(step) ?? 0) + h);
    for (const e of o.events) if (e.kind === 'message') told.set(e.to, (told.get(e.to) ?? 0) + 1);
  }
  return flow.people.map(p => {
    const mine = flow.steps.filter(s => s.by === p.id).map(s => s.id);
    return {
      person: p.id,
      steps: mine,
      decides: mine.filter(id => flow.moves.some(m => m.from === id && m.choice !== undefined)),
      hours: tick(mine.reduce((sum, id) => sum + (spent.get(id) ?? 0), 0) / n),
      told: (told.get(p.id) ?? 0) / n,
      handsOff: handsOff(flow, p, mine),
    };
  });
}

// How many steps in other organisations the moves out of `mine` lead to, counting a move to two of them as two
function handsOff(flow: Flow, p: Person, mine: string[]): number {
  if (p.org === undefined) return 0;
  const orgOfStep = (id: string) => {
    const by = flow.steps.find(s => s.id === id)?.by;
    return flow.people.find(q => q.id === by)?.org;
  };
  return flow.moves
    .filter(m => mine.includes(m.from))
    .flatMap(m => m.to)
    .filter(to => {
      const org = orgOfStep(to);
      return org !== undefined && org !== p.org;
    }).length;
}

// The hours each step took in one run: each finish is paired with the earliest start of that step not yet finished. A step
// that two branches run at once takes the same time in each, so the pairing doesn't change the sum, and a start with no
// finish (the case stopped first) is left out.
function took(o: Outcome): Map<string, Hours> {
  const running = new Map<string, Hours[]>();
  const sums = new Map<string, Hours>();
  for (const e of o.events) {
    if (e.kind === 'start') running.set(e.step, [...(running.get(e.step) ?? []), e.at]);
    if (e.kind !== 'finish') continue;
    const begun = running.get(e.step)?.shift();
    if (begun !== undefined) sums.set(e.step, (sums.get(e.step) ?? 0) + e.at - begun);
  }
  return sums;
}
