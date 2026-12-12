import type { Finding } from '../engine/checks.ts';
import { findings, roleStats } from '../engine/checks.ts';
import { hoursText } from '../engine/cond.ts';
import type { Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { fieldLabel, personName, stepName } from '../engine/words.ts';

// What the Roles view says: what the process gets wrong by its shape, in plain words, and who carries what over the cases
// that ran. Pure, so Node can read it without drawing anything.

export type Line = { ok: boolean; title: string; detail: string };

export const andList = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const orList = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;

const KINDS: Finding['kind'][] = ['no-authority', 'unseen', 'unreachable', 'idle'];

// a step whose moves offer a choice is decided, any other is worked
const verbOf = (flow: Flow, step: string): string =>
  flow.moves.some(m => m.from === step && m.choice !== undefined) ? 'decides' : 'works';

function problem(flow: Flow, f: Finding): Line {
  switch (f.kind) {
    case 'no-authority': {
      const step = stepName(flow, f.step);
      const person = personName(flow, f.person);
      if (f.holders.length === 0)
        return { ok: false, title: `Nobody can do ${step}`, detail: `${step} needs “${f.needs}”, and no one has it.` };
      const holders = f.holders.map(h => personName(flow, h));
      return {
        ok: false,
        title: `${person} can’t do ${step}`,
        detail: `${step} needs “${f.needs}”, which ${person} doesn’t have. ${andList(holders)} ${holders.length === 1 ? 'does' : 'do'}.`,
      };
    }
    case 'unseen': {
      const person = personName(flow, f.person);
      const label = fieldLabel(flow, f.field);
      return {
        ok: false,
        title: `${person} ${verbOf(flow, f.step)} without “${label}”`,
        detail: `${stepName(flow, f.step)} uses ${label}, which ${person} can’t see.`,
      };
    }
    case 'unreachable':
      return {
        ok: false,
        title: `${stepName(flow, f.step)} is never reached`,
        detail: `No path of moves from the first step leads to it, so no case ever does it.`,
      };
    case 'idle': {
      const person = personName(flow, f.person);
      return {
        ok: false,
        title: `${person} has nothing to do`,
        detail: `${person} does no step and is sent no message.`,
      };
    }
    default: {
      const unhandled: never = f;
      return unhandled;
    }
  }
}

function allWell(flow: Flow, kind: Finding['kind']): Line {
  switch (kind) {
    case 'no-authority':
      return {
        ok: true,
        title: 'Everyone has the authority they need',
        detail: 'Each step is done by someone who may.',
      };
    case 'unseen':
      return {
        ok: true,
        title: 'Everyone sees what they use',
        detail: 'Each step’s person can see every field it uses.',
      };
    case 'unreachable':
      return { ok: true, title: 'Every step can be reached', detail: 'Some path of moves leads to each step.' };
    case 'idle': {
      const names = andList(flow.people.map(p => p.name));
      const steps = flow.people.every(p => flow.steps.some(s => s.by === p.id));
      return {
        ok: true,
        title: steps ? 'Everyone has a step' : 'Everyone has something to do',
        detail: `${names} each do a step or are sent a message.`,
      };
    }
    default: {
      const unhandled: never = kind;
      return unhandled;
    }
  }
}

// what is wrong first, in the flow's order, then a line for each kind of check that found nothing
export function checkLines(flow: Flow): Line[] {
  const found = findings(flow);
  const clear = KINDS.filter(k => !found.some(f => f.kind === k));
  return [...found.map(f => problem(flow, f)), ...clear.map(k => allWell(flow, k))];
}

export type RoleRow = {
  id: string;
  who: string;
  steps: string;
  decides: string;
  authority: string;
  handsOff: string;
  time: string;
  told: string;
};

const joined = (items: string[]): string => (items.length > 0 ? items.join(', ') : '');

// one a person, in the flow's order; a part that is empty is '' so the view can say it is none
export function roleRows(flow: Flow, runs: Outcome[]): RoleRow[] {
  return roleStats(flow, runs).flatMap(s => {
    const p = flow.people.find(x => x.id === s.person);
    if (!p) return [];
    const offered = flow.moves.flatMap(m =>
      s.decides.includes(m.from) && m.choice !== undefined ? [m.optional ? `${m.choice} (optional)` : m.choice] : [],
    );
    return [
      {
        id: p.id,
        who: `${p.name} · ${p.role}`,
        steps: joined(s.steps.map(id => stepName(flow, id))),
        decides: orList([...new Set(offered)]),
        authority: joined(p.authority),
        handsOff: s.handsOff === 0 ? '' : `${s.handsOff} ${s.handsOff === 1 ? 'step' : 'steps'}`,
        time: s.steps.length === 0 ? '' : hoursText(s.hours),
        told: Number.isInteger(s.told) ? String(s.told) : s.told.toFixed(1),
      },
    ];
  });
}
